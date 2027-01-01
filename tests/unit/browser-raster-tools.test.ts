// @vitest-environment node
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/workerCall', async () => (await import('./local-raster-setup')).workerInThisThread());
vi.mock('../../src/overlay/wasm/projicio_wasm', async (original) =>
  (await import('./local-raster-setup')).projicioWasm(original as never),
);

import type { Bbox } from '../../src/lib/bbox';
import { readWindow } from '../../src/features/localRasters/cellReader';
import { openLocalRaster, type LocalRaster } from '../../src/features/localRasters/localRasters';
import { openTiff } from '../../src/features/localRasters/rasterFile';
import ops from '../../src/features/rasterTools/browser/browserRasterOps.json';
import { computeTool, OTHER_TOOLS, RASTER_TOOLS, type ToolRaster } from '../../src/features/rasterTools/browser/computeTool';
import { initSync } from '../../src/features/rasterTools/browser/terrano-wasm/terrano_wasm';
import { toolJob } from '../../src/features/rasterTools/browser/toolJob';
import { contourFeatures, outlineFeatures } from '../../src/features/rasterTools/browser/toolResult';
import type { RasterOp } from '../../src/features/rasterTools/rasterOps';
import { firstValues, sentSettings } from '../../src/features/rasterTools/settings';
import { coordinatesToLonLat } from '../../src/overlay/projicio';
import { namedFile, rasterFixture, stubFileReader } from './local-raster-setup';

const OPS = ops as unknown as RasterOp[];

beforeAll(() => {
  stubFileReader();
  initSync({ module: readFileSync('src/features/rasterTools/browser/terrano-wasm/terrano_wasm_bg.wasm') });
});

const open = (name: string) => openLocalRaster({ name, data: rasterFixture(name), files: [] });

function opened(kind: string): RasterOp {
  const op = OPS.find((candidate) => candidate.kind === kind);
  if (!op) throw new Error(`no ${kind}`);
  return op;
}

async function job(kind: string, input: LocalRaster, settings: object = {}, more: { region?: Bbox; classes?: LocalRaster } = {}) {
  const op = opened(kind);
  const defaults = sentSettings(op, firstValues(op));
  const { region = null, classes = null } = more;
  return toolJob({ op, input, settings: { ...defaults, ...settings }, region, classes, metresPerHeightUnit: 1, name: kind });
}

async function computed(...given: Parameters<typeof job>): Promise<ToolRaster & { cells: Float64Array; width: number }> {
  const answer = await computeTool(await job(...given));
  if (answer.kind !== 'raster') throw new Error(`${given[0]} gave ${answer.kind}`);
  const file = await openTiff(new Blob(answer.geotiff));
  const [level] = file.levels;
  const { width, height } = level;
  return { ...answer, width, cells: await readWindow(file, level, 0, { left: 0, top: 0, width, height }) };
}

async function lonLat(crs: string, x: number, y: number): Promise<[number, number]> {
  const [longitude, latitude] = await coordinatesToLonLat(crs, new Float64Array([x, y]));
  return [longitude, latitude];
}

// west, south, east and north of columns 10 to 29 and rows 5 to 24 of the mountain
async function viewOfMountain(): Promise<Bbox> {
  const [west, south] = await lonLat('EPSG:26913', 454504.5, 4395481.5);
  const [east, north] = await lonLat('EPSG:26913', 454522.5, 4395500.5);
  return [west, south, east, north];
}

it('has every tool of its list of settings', () => {
  expect([...Object.keys(RASTER_TOOLS), ...OTHER_TOOLS].sort()).toEqual(OPS.map(({ kind }) => kind).sort());
});

describe('terrain tools', () => {
  // gdaldem 3.13.3 wrote these for columns 1, 20 and 46 of rows 1, 10 and 38
  it.each([
    ['slope', [24.3461589813232, 24.9331588745117, 27.0574359893799], 1e-4],
    ['aspect', [46.2132949829102, 40.3353042602539, 60.5863037109375], 1e-4],
    ['hillshade', [163, 170, 139], 1],
  ])('gives the %s that gdaldem gives', async (kind, expected, tolerance) => {
    const { cells, width } = await computed(kind, await open('mountain-utm13.tif'));
    const found = [cells[width + 1], cells[10 * width + 20], cells[38 * width + 46]];
    expected.forEach((value, index) => {
      expect(Math.abs(found[index] - value)).toBeLessThanOrEqual(tolerance);
    });
    expect(cells[0]).toBeNaN();
  });

  it('computes a part of the raster as it computes the whole', async () => {
    const mountain = await open('mountain-utm13.tif');
    const [whole, part] = [
      await computed('focal', mountain, { radius: 3, op: 'median' }),
      await computed('focal', mountain, { radius: 3, op: 'median' }, { region: await viewOfMountain() }),
    ];
    const [left, top] = [10, 5];
    expect(part.width).toBeLessThan(whole.width);
    expect(part.cells.length).toBeGreaterThan(300);
    part.cells.forEach((value, cell) => {
      const [column, row] = [cell % part.width, Math.floor(cell / part.width)];
      expect(value).toBe(whole.cells[(row + top) * whole.width + column + left]);
    });
  });

  it('puts contour lines on the heights between two cells', async () => {
    const mountain = await open('mountain-utm13.tif');
    const lines = await job('contours', mountain, { interval: 10, base: 0 });
    const answer = await computeTool(lines);
    if (answer.kind !== 'lines') throw new Error('no lines');
    const { geojson, summary } = await contourFeatures(answer.flat, mountain, lines);
    expect(geojson.features.map(({ properties }) => properties?.elevation)).toEqual([2750, 2760, 2770]);
    expect(summary).toMatchObject({ kind: 'features', count: 3 });
    const { west, east } = { west: mountain.bounds[0], east: mountain.bounds[2] };
    for (const { geometry } of geojson.features) {
      for (const [longitude] of (geometry as GeoJSON.MultiLineString).coordinates.flat()) {
        expect(longitude).toBeGreaterThan(west);
        expect(longitude).toBeLessThan(east);
      }
    }
  });

  it('sees no further than its radius', async () => {
    const observer = await lonLat('EPSG:26913', 454520.5, 4395486.5);
    const { cells, width, summary } = await computed('viewshed', await open('mountain-utm13.tif'), { observer, radius: 8 });
    expect(width).toBe(17);
    expect(cells[8 * width + 8]).toBe(1);
    expect(cells[0]).toBeNaN();
    expect(summary).toMatchObject({ kind: 'classes', areas: [{ value: 1 }] });
  });

  it('gives every cell a way out of the area and all of it a basin', async () => {
    const mountain = await open('mountain-utm13.tif');
    const area = await computed('flow_accumulation', mountain);
    const basins = await computed('watershed', mountain);
    expect(area.cells.every((squareMetres) => squareMetres >= 0.999)).toBe(true);
    expect(basins.cells.every((basin) => basin >= 1)).toBe(true);
    if (basins.summary.kind !== 'classes') throw new Error('no classes');
    const total = basins.summary.areas.reduce((sum, { square_metres: squareMetres }) => sum + squareMetres, 0);
    expect(total + basins.summary.other_square_metres).toBeCloseTo(48 * 40, 6);
  });

  it('says that a flood starts on dry ground', async () => {
    const start = await lonLat('EPSG:26913', 454520.5, 4395486.5);
    const dry = job('flood_depth', await open('mountain-utm13.tif'), { water_level: 100, starting_points: [start] });
    await expect(dry.then(computeTool)).rejects.toThrow('Point 1 is not in the water');
  });
});

describe('tools for classes', () => {
  it('reads the result of another tool', async () => {
    const mountain = await open('mountain-utm13.tif');
    const steps = [{ min: 0, max: 2760, value: 1 }, { min: 2760, max: 9000, value: 2 }];
    const { geotiff, summary } = await computed('reclassify', mountain, { classes: steps });
    const classes = await openLocalRaster({ name: 'classes', data: namedFile('classes.tif', new Blob(geotiff)), files: [] });
    if (summary.kind !== 'classes') throw new Error('no classes');
    expect(summary.areas.reduce((sum, { square_metres: squareMetres }) => sum + squareMetres, 0)).toBeCloseTo(48 * 40, 6);

    const statistics = await computed('class_statistics', mountain, { classes: 'classes', statistic: 'max' }, { classes });
    if (statistics.summary.kind !== 'class_statistics') throw new Error('no statistics');
    const [low, high] = statistics.summary.classes;
    expect(low.highest).toBeLessThan(2760);
    expect(high.lowest).toBeGreaterThanOrEqual(2760);
    expect(new Set(statistics.cells)).toEqual(new Set([low.highest, high.highest]));

    const outlined = await job('polygonize', classes);
    const answer = await computeTool(outlined);
    if (answer.kind !== 'areas') throw new Error('no areas');
    const { geojson } = await outlineFeatures(answer.flat, classes, outlined);
    const features = geojson.features.map(({ properties, geometry }) => ({ value: Number(properties?.value), geometry }));
    const burnt = await computed('rasterize', mountain, { features });
    expect([...burnt.cells]).toEqual([...(await computed('reclassify', mountain, { classes: steps })).cells]);
  });

  it('gives the areas of cells in degrees in square metres', async () => {
    // 32 x 64 cells of 0.01 degrees from 46.36 to 47 north
    const { summary } = await computed('reclassify', await open('photo-jpeg.tif'), { classes: [{ min: 0, max: 256, value: 7 }] });
    if (summary.kind !== 'classes') throw new Error('no classes');
    // three bands of the ellipsoidal area of the part that the mask shows
    expect(summary.areas[0].square_metres / (3 * 24.426e3 * 71.156e3)).toBeCloseTo(1, 2);
  });
});

describe('refusals', () => {
  it('names what the browser cannot compute on', async () => {
    const photo = await open('photo-jpeg.tif');
    await expect(job('slope', photo)).rejects.toThrow('with one band, and this one has 3');
    const { geotiff } = await computed('bandmath', photo, { expr: 'b0' });
    const degrees = await openLocalRaster({ name: 'red', data: namedFile('red.tif', new Blob(geotiff)), files: [] });
    await expect(job('slope', degrees)).rejects.toThrow('measures in metres, and the raster is in degrees');
    await expect(job('bandmath', { ...photo, width: 5000, height: 5000 }, { expr: 'b0' })).rejects.toThrow('up to 4096 x 4096');
    await expect(job('focal', { ...photo, placement: [7, 0.01, 0, 47, 0, -0.02] })).rejects.toThrow('square cells only');
  });

  it('refuses a wrong formula, and outlines of measurements', async () => {
    const mountain = await open('mountain-utm13.tif');
    await expect(job('bandmath', mountain, { expr: 'b0 +' }).then(computeTool)).rejects.toThrow('expression ends');
    await expect(job('bandmath', mountain, { expr: 'b3' }).then(computeTool)).rejects.toThrow('last band of the raster is b0');
    await expect(job('polygonize', mountain).then(computeTool)).rejects.toThrow('Make classes with Reclassify first');
    await expect(job('contours', mountain, { interval: 0.0001 }).then(computeTool)).rejects.toThrow('points, which is the most');
  });
});
