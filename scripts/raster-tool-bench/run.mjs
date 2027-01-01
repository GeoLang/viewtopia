import { readdirSync, readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { build, preview } from 'vite';

const SLOW = { repeats: 1 };
const TOOLS = {
  slope: {},
  aspect: {},
  hillshade: {},
  focal: { settings: { radius: 3 } },
  median: { kind: 'focal', settings: { radius: 3, op: 'median' } },
  reclassify: { settings: { classes: [0, 250, 500, 750].map((min) => ({ min, max: min + 250, value: min })) } },
  bandmath: { settings: { expr: 'sqrt(b0) * 2 + 1' } },
  class_statistics: {},
  flow_direction: {},
  flow_accumulation: {},
  viewshed: { viewshedRadius: 512, settings: { height: 300 } },
  viewshed_far: { kind: 'viewshed', viewshedRadius: 1500, settings: { height: 300 }, ...SLOW },
  kriging: { points: 200 },
  kriging_most_points: { kind: 'kriging', points: 2000, ...SLOW },
};

const { values: options } = parseArgs({
  options: {
    sides: { type: 'string', default: '1024,4096' },
    tools: { type: 'string', default: Object.keys(TOOLS).join() },
    repeats: { type: 'string', default: '5' },
    // that the page finds in navigator.hardwareConcurrency
    cores: { type: 'string' },
    // in place of the limit of 4096 cells a side
    limit: { type: 'string' },
  },
});

const here = fileURLToPath(new URL('.', import.meta.url));
const TIMED_MODULES = {
  terrano_wasm: 'src/features/rasterTools/browser/terrano-wasm/terrano_wasm.js',
  nubis_surfaces_wasm: 'src/features/surfaces/browser/surfaces-wasm/nubis_surfaces_wasm.js',
  cellReader: 'src/features/localRasters/cellReader.ts',
};
const PARTS = { readWindow: 'read', writeGeotiff: 'write', init: 'start' };

function timedModule(name) {
  const path = fileURLToPath(new URL(`../../${TIMED_MODULES[name]}`, import.meta.url));
  const names = [...readFileSync(path, 'utf8').matchAll(/^export (?:async )?function (\w+)/gm)].map(([, found]) => found);
  const functions = names.map((found) => `export const ${found} = timed('${PARTS[found] ?? 'compute'}', original.${found});`);
  const surfaces = `
    export const { Refusal } = original;
    export const Samples = timedClass('compute', original.Samples);
    for (const name of ['computeRows', 'checks']) {
      const work = original.Surface.prototype[name];
      original.Surface.prototype[name] = function (...settings) { return timed('compute', () => work.apply(this, settings))(); };
    }
    export default original.default;`;
  return [
    `import * as original from '${path}';`,
    `import { timed, timedClass } from '${here}partTimes.js';`,
    ...functions,
    name === 'terrano_wasm' ? `export default timed('${PARTS.init}', original.default);` : '',
    name === 'nubis_surfaces_wasm' ? surfaces : '',
  ].join('\n');
}

const timeParts = () => ({
  name: 'time-parts',
  enforce: 'pre',
  resolveId(source, importer = '') {
    const name = source.split('/').at(-1);
    const isOfATool = /features\/(rasterTools|surfaces)\/browser\/\w+\.ts$/.test(importer);
    return isOfATool && name in TIMED_MODULES ? `\0timed:${name}` : null;
  },
  load: (id) => (id.startsWith('\0timed:') ? timedModule(id.slice('\0timed:'.length)) : null),
  transform: (code, id) =>
    options.limit && id.endsWith('/computeTool.ts') ? code.replace(/MOST_SIDE = \d+/, `MOST_SIDE = ${options.limit}`) : null,
});

function memoryOfChromium() {
  let kibibytes = 0;
  for (const id of readdirSync('/proc').filter((name) => /^\d+$/.test(name))) {
    try {
      if (!readFileSync(`/proc/${id}/cmdline`, 'utf8').includes('--type=renderer')) continue;
      kibibytes += Number(/^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${id}/smaps_rollup`, 'utf8'))?.[1] ?? 0);
    } catch (failure) {
      // processes end between the two reads
      if (!['ENOENT', 'ESRCH', 'EACCES'].includes(failure.code)) throw failure;
    }
  }
  return kibibytes / 2 ** 20;
}

async function withPeakMemory(work) {
  const before = memoryOfChromium();
  let peak = before;
  const timer = setInterval(() => {
    peak = Math.max(peak, memoryOfChromium());
  }, 100);
  try {
    return { ...(await work()), gibibytes: peak - before };
  } finally {
    clearInterval(timer);
  }
}

const COLUMNS = ['starting', 'read', 'compute', 'write', 'rest', 'total', 'opening', 'tiles'];

function row(name, side, runs) {
  const spread = (column) => {
    const sorted = runs.map((run) => run[column]).sort((one, other) => one - other);
    const [low, middle, high] = [sorted[0], sorted[sorted.length >> 1], sorted.at(-1)];
    return runs.length > 1 ? `${Math.round(middle)} (${Math.round(low)} to ${Math.round(high)})` : `${Math.round(middle)}`;
  };
  const memory = Math.max(...runs.map(({ gibibytes }) => gibibytes)).toFixed(1);
  return `| ${[name, side, runs.length, runs[0].workers, ...COLUMNS.map(spread), memory].join(' | ')} |`;
}

const folder = await mkdtemp(join(tmpdir(), 'raster-tool-bench-'));
const shared = { configFile: false, root: here, logLevel: 'error' };
await build({
  ...shared,
  plugins: [timeParts()],
  worker: { format: 'es', plugins: () => [timeParts()] },
  build: { target: 'es2022', outDir: folder, emptyOutDir: true, rollupOptions: { input: join(here, 'page.html') } },
});
const server = await preview({ ...shared, build: { outDir: folder } });
const browser = await chromium.launch();
try {
  console.log(`load of the machine at the start: ${loadavg().map((load) => load.toFixed(1)).join(', ')}`);
  console.log(`| ${['tool', 'side', 'runs', 'workers', ...COLUMNS.map((column) => `${column}, ms`), 'memory, GB'].join(' | ')} |`);
  console.log(`|${'---|'.repeat(COLUMNS.length + 5)}`);
  for (const side of options.sides.split(',').map(Number)) {
    const page = await browser.newPage();
    page.on('pageerror', (failure) => console.error(failure));
    if (options.cores) {
      await page.addInitScript((cores) => Object.defineProperty(navigator, 'hardwareConcurrency', { value: cores }), Number(options.cores));
    }
    await page.goto(`${server.resolvedUrls.local[0]}page.html`);
    await page.waitForFunction(() => window.rasterToolBench);
    await page.evaluate((cells) => window.rasterToolBench.openRasters(cells), side);
    for (const name of options.tools.split(',')) {
      const { repeats = Number(options.repeats), ...tool } = { kind: name, ...TOOLS[name] };
      const runs = [];
      try {
        for (let repeat = 0; repeat < repeats; repeat++) {
          runs.push(await withPeakMemory(() => page.evaluate(([given, cells]) => window.rasterToolBench.run(given, cells), [tool, side])));
        }
        console.log(row(name, side, runs));
      } catch (failure) {
        console.log(`| ${name} | ${side} | ${failure.message.split('\n')[0]} |`);
      }
    }
    await page.close();
    console.log(`load of the machine after ${side}: ${loadavg().map((load) => load.toFixed(1)).join(', ')}`);
  }
} finally {
  await browser.close();
  await server.close();
  await rm(folder, { recursive: true });
}
