import { unzipSync } from 'fflate';
import { expect, it } from 'vitest';
import { METRES_PER_FOOT, distanceBetween, lengthText, unitName } from '../../src/scanPage/lengths';
import { drawnTileset } from '../../src/scanPage/scanReader';
import { onScreen, pointNear, roundTicks, viewOfWholeSlice, zoomedAt } from '../../src/scanPage/slicePlot';
import { tilesetZip } from '../../src/scanPage/tilesetZip';
import type { ScanSlice, TilesetJson } from '../../src/scanPage/worker';

const LOWERED = Array.from({ length: 16 }, (_, index) => index);
const TRUE_HEIGHT = LOWERED.map((value) => value + 100);

const tileset = (): TilesetJson => ({
  asset: { version: '1.1', tilesetVersion: '1.0.0' },
  root: { content: { uri: 'root.pnts' }, transform: LOWERED, children: [{ content: { uri: '0.pnts' } }] },
});
const contentByName = new Map([
  ['root.pnts', new Blob([new Uint8Array([1])])],
  ['0.pnts', new Blob([new Uint8Array([2, 2])])],
]);

it('draws every tile from a blob url and leaves the tileset for the download alone', async () => {
  const blobByUrl = new Map<string, Blob>();
  URL.createObjectURL = (blob: Blob) => {
    const url = `blob:tile-${blobByUrl.size}`;
    blobByUrl.set(url, blob);
    return url;
  };
  URL.revokeObjectURL = (url: string) => blobByUrl.delete(url);
  const original = tileset();

  const drawn = drawnTileset(original, contentByName);

  const written: TilesetJson = JSON.parse(await (blobByUrl.get(drawn.url) as Blob).text());
  expect(written.asset).toEqual({ version: '1.1' });
  expect(blobByUrl.get(written.root.content?.uri ?? '')?.size).toBe(1);
  expect(blobByUrl.get(written.root.children?.[0].content?.uri ?? '')?.size).toBe(2);
  expect(original).toEqual(tileset());
  drawn.release();
  expect(blobByUrl.size).toBe(0);
});

it('downloads a scan at its true height with every tile under its name', async () => {
  const placed = {
    tileset: tileset(),
    groundHeight: 400,
    metresPerHeightUnit: 1,
    trueHeightTransform: TRUE_HEIGHT,
  };

  const zip = await tilesetZip({ placed, contentByName });

  const files = unzipSync(new Uint8Array(await zip.arrayBuffer()));
  expect(Object.keys(files).sort()).toEqual(['0.pnts', 'root.pnts', 'tileset.json']);
  expect([...files['0.pnts']]).toEqual([2, 2]);
  const written: TilesetJson = JSON.parse(new TextDecoder().decode(files['tileset.json']));
  expect(written.root.transform).toEqual(TRUE_HEIGHT);
  expect(written.root.content?.uri).toBe('root.pnts');
});

it('measures the straight, horizontal and vertical distance', () => {
  expect(distanceBetween([1, 1, 10], [4, 5, -2])).toEqual({ straight: 13, horizontal: 5, vertical: -12 });
});

it('names feet and US survey feet apart', () => {
  expect([1, METRES_PER_FOOT, 1200 / 3937].map(unitName)).toEqual(['m', 'ft', 'US ft']);
  expect(lengthText(3.048)).toBe('3.05 m (10.00 ft)');
});

const sliceOf = (places: number[]): ScanSlice => ({
  onePointIn: 1,
  places: Float32Array.from(places),
  colors: new Uint8Array((places.length / 2) * 3),
  intensities: new Uint16Array(places.length / 2),
  classifications: new Uint8Array(places.length / 2),
});

it('fits a slice in the panel and keeps the point under the pointer while zooming', () => {
  const size = { width: 1000, height: 300 };
  const slice = sliceOf([0, 5, 50, 12, 100, 20]);
  const view = viewOfWholeSlice(slice, 100, size, 1);
  for (const place of [{ along: 0, height: 5 }, { along: 100, height: 20 }]) {
    const [x, y] = onScreen(place, view);
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(size.width);
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(size.height);
  }

  const pointer = onScreen({ along: 50, height: 12 }, view);
  const zoomed = zoomedAt(view, pointer, 4);

  const [x, y] = onScreen({ along: 50, height: 12 }, zoomed);
  expect(x).toBeCloseTo(pointer[0], 6);
  expect(y).toBeCloseTo(pointer[1], 6);
  expect(pointNear(slice, zoomed, [pointer[0] + 3, pointer[1]], 12)).toBe(1);
  expect(pointNear(slice, zoomed, [pointer[0] + 30, pointer[1]], 12)).toBeNull();
});

it('puts axis ticks at round numbers', () => {
  expect(roundTicks(409.3, 431, 5)).toEqual([410, 415, 420, 425, 430]);
});
