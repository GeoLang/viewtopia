import { localTile, openLocalRaster } from '../../src/features/localRasters/localRasters';
import { mercatorX, mercatorY } from '../../src/features/localRasters/mercator';
import ops from '../../src/features/rasterTools/browser/browserRasterOps.json';
import initTerrano, { reclassify, writeGeotiff } from '../../src/features/rasterTools/browser/terrano-wasm/terrano_wasm';
import { toolJob } from '../../src/features/rasterTools/browser/toolJob';
import { computedSurface, computedTool } from '../../src/features/rasterTools/browser/toolWorkers';
import { firstValues, sentSettings } from '../../src/features/rasterTools/settings';
import { coordinatesToLonLat } from '../../src/overlay/projicio';

const CRS = 'EPSG:32632';
const ORIGIN = [400_000, 5_200_000];
const CELL_SIZE = 2;
const DRAWN_PIXELS = 1024;
const TILE_PIXELS = 256;
const HEIGHT_CLASSES = Array.from({ length: 10 }, (_, step) => ({ min: step * 100, max: (step + 1) * 100, value: step + 1 }));

function randomCorners(side, seed) {
  let state = seed;
  return Float64Array.from({ length: side * side }, () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  });
}

// heights from 0 to 1000 m, rounded to 1 cm
function terrain(side) {
  const heights = new Float64Array(side * side);
  for (let spacing = 512, rise = 500; spacing >= 2; spacing /= 2, rise /= 2) {
    const cornerSide = Math.ceil(side / spacing) + 2;
    const corners = randomCorners(cornerSide, spacing);
    for (let row = 0; row < side; row++) {
      const above = Math.floor(row / spacing) * cornerSide;
      const down = (row % spacing) / spacing;
      for (let column = 0; column < side; column++) {
        const at = above + Math.floor(column / spacing);
        const across = (column % spacing) / spacing;
        const top = corners[at] * (1 - across) + corners[at + 1] * across;
        const bottom = corners[at + cornerSide] * (1 - across) + corners[at + cornerSide + 1] * across;
        heights[row * side + column] += rise * (top * (1 - down) + bottom * down);
      }
    }
  }
  return heights.map((height) => Math.round(height * 100) / 100);
}

async function rasterOf(name, cells, side, format) {
  const bytes = writeGeotiff(cells, side, side, 32632, false, ...ORIGIN, CELL_SIZE, format, format === 'f32' ? Number.NaN : 255);
  return openLocalRaster({ name, data: { path: `${name}.tif`, file: new File([bytes], `${name}.tif`) }, files: [] });
}

let rasters;

async function openRasters(side) {
  await initTerrano();
  const heights = terrain(side);
  const classes = reclassify(heights, side, side, HEIGHT_CLASSES.flatMap(({ min, max, value }) => [min, max, value]));
  rasters = { heights: await rasterOf('heights', heights, side, 'f32'), classes: await rasterOf('classes', classes, side, 'u8') };
}

async function surfaceRequest(side, pointCount) {
  const places = randomCorners(64, 1).slice(0, pointCount * 2).map((share) => share * side * CELL_SIZE);
  const lonLat = await coordinatesToLonLat(CRS, places.map((place, at) => ORIGIN[at % 2] + place));
  const points = Array.from({ length: pointCount }, (_, point) => [lonLat[point * 2], lonLat[point * 2 + 1], Math.sin(places[point * 2] / 300) * 50 + point % 7]);
  return { points, method: 'kriging', name: 'kriging', cell_size: CELL_SIZE };
}

async function jobOf({ kind, settings = {}, viewshedRadius, points }, side) {
  if (kind === 'kriging') return surfaceRequest(side, points);
  const op = ops.find((candidate) => candidate.kind === kind);
  const middle = [ORIGIN[0] + (side / 2 + 0.5) * CELL_SIZE, ORIGIN[1] - (side / 2 + 0.5) * CELL_SIZE];
  const observer = viewshedRadius && { observer: [...(await coordinatesToLonLat(CRS, new Float64Array(middle)))], radius: viewshedRadius * CELL_SIZE };
  const given = { ...sentSettings(op, firstValues(op)), ...settings, ...observer };
  const classes = kind === 'class_statistics' ? rasters.classes : null;
  return toolJob({ op, input: rasters.heights, settings: given, region: null, metresPerHeightUnit: 1, classes, name: kind });
}

async function drawn({ geotiff }) {
  const file = new File(geotiff, 'result.tif');
  const start = performance.now();
  const raster = await openLocalRaster({ name: 'result', data: { path: 'result.tif', file }, files: [] });
  const opened = performance.now();
  const [west, south, east, north] = raster.bounds;
  const tiles = 2 ** Math.round(Math.log2(DRAWN_PIXELS / ((mercatorX(east) - mercatorX(west)) * TILE_PIXELS)));
  const addresses = [];
  for (let y = Math.floor(mercatorY(north) * tiles); y < mercatorY(south) * tiles; y++) {
    for (let x = Math.floor(mercatorX(west) * tiles); x < mercatorX(east) * tiles; x++) addresses.push({ z: Math.log2(tiles), x, y });
  }
  await Promise.all(addresses.map((address) => localTile(raster.id, address)));
  return { opening: opened - start, tiles: performance.now() - opened };
}

const channel = new BroadcastChannel('raster-tool-part-times');

async function run(tool, side) {
  const parts = [];
  channel.onmessage = ({ data }) => parts.push(data);
  const start = performance.timeOrigin + performance.now();
  const job = await jobOf(tool, side);
  const answer = await (tool.kind === 'kriging' ? computedSurface : computedTool)(job);
  const end = performance.timeOrigin + performance.now();
  // messages of a stopped worker come after its answer
  await new Promise((resolve) => setTimeout(resolve, 100));
  const workers = parts.filter(({ part }) => part === 'start').length;
  // a surface starts one more worker at the end, which joins the parts
  const firstStarted = Math.min(...parts.filter(({ part }) => part === 'start').map((time) => time.end));
  const sumOf = (part) => parts.filter((time) => time.part === part).reduce((sum, time) => sum + time.end - time.start, 0) / workers;
  const sums = Object.fromEntries(['read', 'compute', 'write'].map((part) => [part, sumOf(part)]));
  const starting = firstStarted - start;
  const total = end - start;
  const { opening, tiles } = await drawn(answer);
  return { workers, starting, ...sums, rest: total - starting - sums.read - sums.compute - sums.write, total, opening, tiles };
}

window.rasterToolBench = { openRasters, run };
