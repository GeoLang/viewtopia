// @vitest-environment node
import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/workerCall', async () => (await import('./local-raster-setup')).workerInThisThread());
vi.mock('../../src/overlay/wasm/projicio_wasm', async (original) =>
  (await import('./local-raster-setup')).projicioWasm(original as never),
);

import { openLocalRaster, type LocalRaster } from '../../src/features/localRasters/localRasters';
import ops from '../../src/features/rasterTools/browser/browserRasterOps.json';
import { computeStrip, computeTool, type ToolJob, type ToolRaster } from '../../src/features/rasterTools/browser/computeTool';
import { joinStrips } from '../../src/features/rasterTools/browser/joinStrips';
import { initSync, writeGeotiff } from '../../src/features/rasterTools/browser/terrano-wasm/terrano_wasm';
import { toolJob } from '../../src/features/rasterTools/browser/toolJob';
import { cancelBrowserRun, computedSurface, computedTool, stripsOf } from '../../src/features/rasterTools/browser/toolWorkers';
import type { RasterOp } from '../../src/features/rasterTools/rasterOps';
import { firstValues, sentSettings } from '../../src/features/rasterTools/settings';
import type { Bbox } from '../../src/lib/bbox';
import { namedFile, stubFileReader } from './local-raster-setup';

const TILE_ROWS = 512;
const HEIGHT = 3 * TILE_ROWS + 37;

const UTM = { epsg: 32632, isDegrees: false, origin: [400_000, 5_200_000], cellSize: 2.3 } as const;
const DEGREES = { epsg: 4326, isDegrees: true, origin: [7, 61], cellSize: 0.01 } as const;

// with empty cells beside the first and the last row of tiles, and hills without round numbers
function hills(width: number, bandCount: number): Float64Array {
  return Float64Array.from({ length: width * HEIGHT * bandCount }, (_, cell) => {
    const [column, row] = [cell % width, Math.floor(cell / width) % HEIGHT];
    const isEmpty = (column % 97 === 5 && Math.abs(row - TILE_ROWS) < 3) || (column + row * 7) % 1301 === 0;
    return isEmpty ? Number.NaN : 300 + 120 * Math.sin(column / 31 + cell / 1e6) * Math.cos(row / 47) + ((column * row) % 17) / 3;
  });
}

async function raster(width: number, { bandCount = 1, place = UTM as typeof UTM | typeof DEGREES } = {}): Promise<LocalRaster> {
  const { epsg, isDegrees, origin, cellSize } = place;
  const bytes = writeGeotiff(hills(width, bandCount), width, HEIGHT, epsg, isDegrees, ...origin, cellSize, 'f32', Number.NaN);
  return openLocalRaster({ name: 'hills', data: namedFile('hills.tif', new Blob([bytes as Uint8Array<ArrayBuffer>])), files: [] });
}

async function job(kind: string, input: LocalRaster, settings: object = {}, region: Bbox | null = null): Promise<ToolJob> {
  const op = (ops as unknown as RasterOp[]).find((candidate) => candidate.kind === kind) as RasterOp;
  const given = { ...sentSettings(op, firstValues(op)), ...settings };
  return toolJob({ op, input, settings: given, region, classes: null, metresPerHeightUnit: 0.3048, name: kind });
}

const CLASSES = [{ min: 0, max: 250, value: 1 }, { min: 250, max: 300, value: 2 }, { min: 310, max: 900, value: 7 }];

async function expectStripsToEqualTheWhole(whole: ToolJob, mostStrips: number, count: number): Promise<void> {
  const strips = stripsOf(whole, mostStrips);
  expect(strips).toHaveLength(count);
  const expected = (await computeTool(whole)) as ToolRaster;
  const joined = joinStrips(await Promise.all(strips.map(computeStrip)));
  expect(Buffer.concat(joined.geotiff).equals(Buffer.concat(expected.geotiff))).toBe(true);
  expect(joined.format).toBe(expected.format);
  expect(joined.summary).toEqual(expected.summary);
  expect(joined.classValues && new Set(joined.classValues)).toEqual(expected.classValues && new Set(expected.classValues));
}

beforeEach(stubFileReader);
afterEach(() => vi.unstubAllGlobals());
beforeAll(() => {
  initSync({ module: readFileSync('src/features/rasterTools/browser/terrano-wasm/terrano_wasm_bg.wasm') });
});

describe('a result computed in strips', () => {
  it.each([
    ['slope', {}],
    ['aspect', {}],
    ['hillshade', {}],
    ['focal', { radius: 4, op: 'mean', shape: 'circle' }],
    ['focal', { radius: 7, op: 'standard_deviation' }],
    ['focal', { radius: 3, op: 'median' }],
    ['bandmath', { expr: 'sqrt(b0) / 3' }],
    ['reclassify', { classes: CLASSES }],
  ])('has the bytes and the statistics of one worker for %s %o', async (kind, settings) => {
    const whole = await job(kind, await raster(530), settings);
    for (const strips of [3, 4]) await expectStripsToEqualTheWhole(whole, strips, strips);
  });

  it('joins files with several bands and files with one tile', async () => {
    const bands = await raster(90, { bandCount: 4 });
    await expectStripsToEqualTheWhole(await job('focal', bands, { radius: 2, op: 'mean' }), 9, 4);
    await expectStripsToEqualTheWhole(await job('bandmath', bands, { expr: 'b3 - b1' }), 9, 4);
  });

  it('has the areas of cells in degrees', async () => {
    const whole = await job('reclassify', await raster(90, { bandCount: 2, place: DEGREES }), { classes: CLASSES });
    expect(new Set(whole.squareMetres).size).toBeGreaterThan(HEIGHT / 2);
    await expectStripsToEqualTheWhole(whole, 3, 3);
  });

  it.each([
    ['above the raster\'s middle', 0.2],
    ['in the last rows', 0.99],
  ])('has the visible ground of one worker from a place %s', async (_, share) => {
    const input = await raster(530);
    const [west, south, east, north] = input.bounds;
    const observer = [west + (east - west) * 0.4, north - (north - south) * share];
    const whole = await job('viewshed', input, { observer, radius: 1900, height: 25 });
    const count = Math.ceil(whole.window.height / TILE_ROWS);
    expect(count).toBeGreaterThan(1);
    await expectStripsToEqualTheWhole(whole, 8, count);
    const { summary } = (await computeTool(whole)) as ToolRaster;
    expect(summary).toMatchObject({ kind: 'classes', areas: [{ value: 0 }, { value: 1 }] });
  });

  it('covers a part of a raster', async () => {
    const input = await raster(530);
    const [west, south, east, north] = input.bounds;
    const region: Bbox = [west, south + (north - south) * 0.1, east, north - (north - south) * 0.2];
    const whole = await job('focal', input, { radius: 5, op: 'sum' }, region);
    expect(whole.window.top % TILE_ROWS).toBeGreaterThan(0);
    await expectStripsToEqualTheWhole(whole, 8, 3);
  });
});

it('computes in one worker what needs the whole raster or cannot be read in parts', async () => {
  const input = await raster(90);
  expect(stripsOf(await job('flow_direction', input), 8)).toHaveLength(1);
  expect(stripsOf(await job('slope', { ...input, chunkHeight: HEIGHT }), 8)).toHaveLength(1);
});

describe('the workers of a run', () => {
  const workers: FakeWorker[] = [];

  class FakeWorker {
    isStopped = false;
    onmessage: (event: object) => void = () => {};
    onerror: (event: object) => void = () => {};
    constructor() {
      workers.push(this);
    }
    postMessage() {}
    terminate() {
      this.isStopped = true;
    }
  }

  async function started(): Promise<{ answer: Promise<unknown> }> {
    workers.length = 0;
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal('navigator', { hardwareConcurrency: 4 });
    const answer = computedTool(await job('slope', await raster(90)));
    expect(workers).toHaveLength(3);
    return { answer };
  }

  const areAllStopped = () => workers.every(({ isStopped }) => isStopped);

  it('all stop when it is cancelled', async () => {
    const { answer } = await started();
    cancelBrowserRun();
    expect(await answer).toBeNull();
    expect(areAllStopped()).toBe(true);
  });

  it('compute a surface in parts, check it in one more, and join it in a last one', async () => {
    workers.length = 0;
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal('navigator', { hardwareConcurrency: 4 });
    const answer = computedSurface({ points: [], method: 'kriging', name: 'rain' });
    expect(workers).toHaveLength(4);
    workers.forEach((worker, index) => {
      worker.onmessage({ data: { answer: index < 3 ? { cells: new Float64Array(1) } : { checks: {} } } });
    });
    await vi.waitFor(() => expect(workers).toHaveLength(5));
    expect(workers.slice(0, 4).every(({ isStopped }) => isStopped)).toBe(true);
    cancelBrowserRun();
    expect(await answer).toBeNull();
    expect(areAllStopped()).toBe(true);
  });

  it('all stop when one fails, with the reason of that one', async () => {
    const { answer } = await started();
    workers[1].onmessage({ data: { problem: 'The formula ends early.', overLimit: null } });
    await expect(answer).rejects.toThrow('The formula ends early.');
    expect(areAllStopped()).toBe(true);
  });

  it('all stop when the browser stops one', async () => {
    const { answer } = await started();
    workers[2].onerror({});
    await expect(answer).rejects.toThrow('It may be out of memory.');
    expect(areAllStopped()).toBe(true);
  });
});
