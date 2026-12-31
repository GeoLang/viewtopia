import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { terrariumPath, terrariumPng, TILE_SOURCES_HEADER } from '../terrariumPng';

const GEOID_GRID = 'src/features/terrain/egm96-half-degree-centimetres.tif';

type Position = [number, number];

let heightAt: (longitude: number, latitude: number) => number;
let sources: string;
let tileStatus: number;
let requestedTiles: string[];

async function answer(url: string): Promise<Response> {
  if (url.includes('egm96')) return new Response(readFileSync(GEOID_GRID));
  const path = terrariumPath(url)!;
  requestedTiles.push(path);
  if (tileStatus !== 200) return new Response(null, { status: tileStatus });
  return new Response(new Uint8Array(terrariumPng(path, heightAt)), {
    headers: { [TILE_SOURCES_HEADER]: sources },
  });
}

const between = ([west, south]: Position, [east, north]: Position, steps = 20): Position[] =>
  Array.from({ length: steps + 1 }, (_, step) => [
    west + ((east - west) * step) / steps,
    south + ((north - south) * step) / steps,
  ]);

// every test starts with no kept tiles
const publicHeights = () => import('../../src/features/terrain/publicHeights');

beforeEach(() => {
  vi.resetModules();
  heightAt = () => 0;
  sources = 'srtm/N46E007.tif';
  tileStatus = 200;
  requestedTiles = [];
  vi.stubGlobal('fetch', vi.fn(answer));
});

afterEach(() => vi.unstubAllGlobals());

describe('a height tile', () => {
  it('has the heights that GDAL reads from it', async () => {
    const { northUpHeights } = await import('../../src/features/terrain/terrariumTile');
    const png = readFileSync('tests/unit/fixtures/terrarium-15-17000-10800.png');

    const heights = northUpHeights(new Uint8Array(png));

    expect([heights[0], heights[255], heights[128 * 256 + 77], heights[255 * 256], heights[65535]]).toEqual([
      30.953125, 33.4296875, 31.70703125, 37.8359375, 34.33203125,
    ]);
    expect(heights.reduce((total, height) => total + height, 0)).toBeCloseTo(2160352.6484375, 3);
  });

  it('is refused when it is another kind of image', async () => {
    const { northUpHeights } = await import('../../src/features/terrain/terrariumTile');
    const png = readFileSync('tests/e2e/fixtures/assets_orthophoto.png');
    expect(() => northUpHeights(new Uint8Array(png))).toThrow('not a 256 x 256 RGB image');
  });
});

describe('heights along a line', () => {
  it('are those of the places, across tiles and the date line', async () => {
    const { heightsAlongLine } = await publicHeights();
    heightAt = (longitude, latitude) => Math.abs(longitude) * 10 - latitude * 20;

    const alps = await heightsAlongLine(between([7.6, 45.9], [7.7, 46]));
    alps.forEach((height, step) => {
      expect(height).toBeCloseTo(76 + step * 0.05 - (45.9 + step * 0.005) * 20, 1);
    });

    const acrossDateLine = await heightsAlongLine(between([179.99, -17], [180.01, -17]));
    expect(acrossDateLine[0]).toBeCloseTo(1799.9 + 340, 1);
    expect(acrossDateLine[20]).toBeCloseTo(1799.9 + 340, 1);
  });

  it('take coarser tiles for a longer line, and never more than 40', async () => {
    const { heightsAlongLine } = await publicHeights();
    const zooms = () => new Set(requestedTiles.map((path) => Number(path.split('/')[0])));

    await heightsAlongLine(between([7.6, 46], [7.65, 46]));
    expect(zooms()).toEqual(new Set([15]));

    requestedTiles = [];
    await heightsAlongLine(between([-120, 45], [-80, 45], 200));
    expect(requestedTiles.length).toBeGreaterThan(20);
    expect(requestedTiles.length).toBeLessThanOrEqual(40);
    expect(zooms()).toEqual(new Set([8]));
  });

  it('use a tile again, and ask again for one that failed', async () => {
    const { heightsAlongLine } = await publicHeights();
    const line = between([7.6, 46], [7.62, 46]);
    tileStatus = 503;
    await expect(heightsAlongLine(line)).rejects.toThrow('answered HTTP 503');

    tileStatus = 200;
    requestedTiles = [];
    await heightsAlongLine(line);
    expect(requestedTiles.length).toBeGreaterThan(0);

    requestedTiles = [];
    await heightsAlongLine(line);
    expect(requestedTiles).toEqual([]);
  });

  it('are above sea level where the source is above the ellipsoid', async () => {
    const { heightsAlongLine } = await publicHeights();
    heightAt = () => 1570;
    sources = 'pgdc_5m/16_54_1_1_5m_v2.0.tif';

    const heights = await heightsAlongLine(between([-16.8, 64.4], [-16.7, 64.4]));

    for (const height of heights) expect(height).toBeCloseTo(1504, 0);
  });

  it('are refused where the tiles have no data, end, or have only the rock below the ice', async () => {
    const { heightsAlongLine } = await publicHeights();
    heightAt = (longitude) => (longitude > 7.61 ? -32768 : 500);
    await expect(heightsAlongLine(between([7.6, 46], [7.62, 46]))).rejects.toThrow('no height for part');
    await expect(heightsAlongLine([[0, 84], [0, 86]])).rejects.toThrow('end at 85°');
    await expect(heightsAlongLine(between([-50, 65], [-30, 80], 100))).rejects.toThrow('shorter line');
  });
});

describe('the globe on the public tiles', () => {
  const TILE_X = 8544;
  const TILE_Y = 2000;
  const LEVEL = 13;

  async function provider() {
    const { publicTerrainProvider } = await import('../../src/features/terrain/publicTerrainProvider');
    return publicTerrainProvider();
  }

  it('gets heights above the ellipsoid', async () => {
    heightAt = (longitude) => longitude * 100;
    const terrain = await provider();
    const rectangle = terrain.tilingScheme.tileXYToRectangle(TILE_X, TILE_Y, LEVEL);
    const { longitude, latitude } = (await import('cesium')).Rectangle.center(rectangle);
    const [longitudeDegrees, latitudeDegrees] = [longitude, latitude].map((angle) => (angle * 180) / Math.PI);
    expect([longitudeDegrees, latitudeDegrees].map(Math.round)).toEqual([8, 46]);

    const tile = (await terrain.requestTileGeometry(TILE_X, TILE_Y, LEVEL))!;

    // EGM96 is 51.9 m above the ellipsoid here, from GDAL on the 15 minute grid
    const aboveGround = tile.interpolateHeight(rectangle, longitude, latitude)! - longitudeDegrees * 100;
    expect(aboveGround).toBeGreaterThan(50.9);
    expect(aboveGround).toBeLessThan(52.9);
  });

  it('is at sea level where the tiles have no data', async () => {
    heightAt = () => -32768;
    const terrain = await provider();
    const rectangle = terrain.tilingScheme.tileXYToRectangle(TILE_X, TILE_Y, LEVEL);
    const tile = (await terrain.requestTileGeometry(TILE_X, TILE_Y, LEVEL))!;
    const height = tile.interpolateHeight(rectangle, rectangle.west, rectangle.north)!;
    expect(height).toBeGreaterThan(50);
    expect(height).toBeLessThan(54);
  });

  it('refines to zoom 15 of the tiles and no deeper', async () => {
    const terrain = await provider();
    expect(terrain.getTileDataAvailable(0, 0, 16)).toBe(true);
    expect(terrain.getTileDataAvailable(0, 0, 17)).toBe(false);
    const { Cartographic } = await import('cesium');
    expect(terrain.availability!.computeMaximumLevelAtPosition(Cartographic.fromDegrees(8, 46))).toBe(16);
  });

  it('waits when many tiles are on their way', async () => {
    const terrain = await provider();
    const answers = Array.from({ length: 13 }, (_, x) => terrain.requestTileGeometry(x, 0, 5));
    expect(answers.filter((asked) => asked === undefined)).toHaveLength(1);
    await Promise.all(answers);
    expect(terrain.requestTileGeometry(0, 0, 5)).toBeDefined();
  });
});
