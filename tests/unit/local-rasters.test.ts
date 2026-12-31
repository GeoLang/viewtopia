// @vitest-environment node
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/workerCall', async () => {
  const { rasterOperations } = await import('../../src/features/localRasters/rasterOperations');
  return { createWorkerCall: () => (op: string, args: never[]) => rasterOperations[op](...args) };
});
vi.mock('../../src/overlay/wasm/projicio_wasm', async (original) => {
  const wasm = await original<typeof import('../../src/overlay/wasm/projicio_wasm')>();
  const bytes = readFileSync('src/overlay/wasm/projicio_wasm_bg.wasm');
  return { ...wasm, default: async () => wasm.initSync({ module: bytes }) };
});

import { coordinatesToLonLat } from '../../src/overlay/projicio';
import type { RasterStyle } from '../../src/features/gisProject/rasterStyle';
import {
  localTile,
  localValues,
  openLocalRaster,
  RasterNotDrawnError,
  type LocalRaster,
} from '../../src/features/localRasters/localRasters';
import { mercatorX, mercatorY } from '../../src/features/localRasters/mercator';

beforeAll(() => {
  // geotiff reads blobs with it, and node has none
  vi.stubGlobal(
    'FileReader',
    class {
      result: ArrayBuffer | null = null;
      onload: (event: object) => void = () => {};
      async readAsArrayBuffer(blob: Blob) {
        this.result = await blob.arrayBuffer();
        this.onload({ target: this });
      }
    },
  );
  vi.stubGlobal(
    'ImageData',
    class {
      constructor(readonly data: Uint8ClampedArray) {}
    },
  );
});

const named = (name: string, contents: BlobPart) => ({ path: name, file: new File([contents], name) });
const fixture = (name: string) => named(name, readFileSync(`tests/fixtures/raster/${name}`));

const open = (name: string, style: RasterStyle | null = null) => openLocalRaster({ name, data: fixture(name), files: [], style });

async function lonLat(crs: string, x: number, y: number): Promise<[number, number]> {
  const [longitude, latitude] = await coordinatesToLonLat(crs, new Float64Array([x, y]));
  return [longitude, latitude];
}

async function colorAt(raster: LocalRaster, [longitude, latitude]: [number, number], z: number): Promise<number[]> {
  const [pixelX, pixelY] = [mercatorX(longitude), mercatorY(latitude)].map((share) => share * 2 ** z * 256);
  const [x, y] = [Math.floor(pixelX / 256), Math.floor(pixelY / 256)];
  const { data } = await localTile(raster.id, { z, x, y });
  const at = ((Math.floor(pixelY) - y * 256) * 256 + Math.floor(pixelX) - x * 256) * 4;
  return [...data.slice(at, at + 4)];
}

describe('values under a click', () => {
  it('are the cells of the file at the place', async () => {
    const { id } = await open('heights-utm32.tif');
    const inside = await lonLat('EPSG:32632', 380000 + 30 * 41.5, 5200000 - 30 * 17.5);
    const withoutValue = await lonLat('EPSG:32632', 380010, 5199990);
    const outside = await lonLat('EPSG:32632', 379990, 5199990);
    expect(await localValues(id, [inside, withoutValue, outside])).toEqual([[17041], [null], null]);
  });

  it('put a file with tie points at cell centres on its cells', async () => {
    const { id } = await open('classes-albers.tif');
    const places = [
      await lonLat('EPSG:3005', 1290000 + 10, 473000 - 10),
      await lonLat('EPSG:3005', 1290000 + 1399, 473000 - 500),
      await lonLat('EPSG:3005', 1290000 + 1401, 473000 - 500),
    ];
    expect(await localValues(id, places)).toEqual([[1], [1], [2]]);
  });
});

describe('a drawn tile', () => {
  const exact: RasterStyle = {
    kind: 'values',
    band: 1,
    matching: 'exact',
    colors: [[1, 'ff0000ff'], [2, '00ff0080'], [3, '0000ffff']],
    clear: [],
  };

  it('has the colours of the project at the place of each class', async () => {
    const raster = await open('classes-albers.tif', exact);
    const place = (column: number) => lonLat('EPSG:3005', 1290000 + 100 * column, 473000 - 1000);
    expect(await colorAt(raster, await place(5), 15)).toEqual([255, 0, 0, 255]);
    expect(await colorAt(raster, await place(20), 15)).toEqual([0, 255, 0, 128]);
    // 3 is the nodata number of the file
    expect(await colorAt(raster, await place(35), 15)).toEqual([0, 0, 0, 0]);
    expect(raster.legend.map(({ label }) => label)).toEqual(['1', '2', '3']);
  });

  it('stretches heights from the lowest to the highest and reads the overview when it is small', async () => {
    const raster = await open('heights-utm32.tif');
    const low = await lonLat('EPSG:32632', 380000 + 30 * 40, 5200000 - 30 * 4);
    const high = await lonLat('EPSG:32632', 380000 + 30 * 40, 5200000 - 30 * 60);
    for (const zoom of [raster.highestZoom, 11]) {
      const [dark, light] = [await colorAt(raster, low, zoom), await colorAt(raster, high, zoom)];
      expect(dark[0]).toBeLessThan(30);
      expect(light[0]).toBeGreaterThan(230);
    }
  });

  it('leaves out what the mask of a photo hides', async () => {
    const raster = await open('photo-jpeg.tif');
    const [red, green, blue, opacity] = await colorAt(raster, [7.1, 46.7], 12);
    expect(Math.abs(red - 200) + Math.abs(green - 40) + Math.abs(blue - 40)).toBeLessThan(8);
    expect(opacity).toBe(255);
    expect(await colorAt(raster, [7.5, 46.7], 12)).toEqual([0, 0, 0, 0]);
  });
});

describe('a grid in text', () => {
  const GRID = 'ncols 3\nnrows 2\nxllcorner 7\nyllcorner 46\ncellsize 0.5\nNODATA_value -9\n1 2 3\n4 -9 6\n';

  it('takes its place from its header and its system from the .prj beside it', async () => {
    const data = named('town.asc', GRID);
    const { id, bounds } = await openLocalRaster({ name: 'town', data, files: [data, named('town.prj', 'EPSG:4326')] });
    expect(await localValues(id, [[7.1, 46.9], [8.4, 46.1], [7.6, 46.1]])).toEqual([[1], [6], [null]]);
    expect(bounds.map((degrees) => Number(degrees.toFixed(1)))).toEqual([7, 46, 8.5, 47]);
  });

  it('is refused without a coordinate system', async () => {
    const data = named('town.asc', GRID);
    await expect(openLocalRaster({ name: 'town', data, files: [data] })).rejects.toThrow('Add its .prj file');
  });
});

it('offers the server for a format that only the server reads', async () => {
  const data = named('image.jp2', '');
  const failure = await openLocalRaster({ name: 'image', data, files: [data] }).catch((reason) => reason);
  expect(failure).toBeInstanceOf(RasterNotDrawnError);
  expect(failure.fitsServer).toBe(true);
});
