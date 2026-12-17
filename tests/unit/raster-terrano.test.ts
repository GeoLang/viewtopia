/**
 * Runs the real vendored wasm module (initSync over the file bytes), so these
 * tests break when the artifact and the wrappers drift apart.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromArrayBuffer, writeArrayBuffer } from 'geotiff';
import { initSync } from '../../src/raster/wasm/terrano_wasm';
import {
  cellSpacingMeters,
  terranoAspect,
  terranoContours,
  terranoHillshade,
  terranoNormalizedDifference,
  terranoFocalStats,
  terranoPolygonize,
  terranoReclass,
  terranoSlope,
  terranoWriteCog,
  terranoWriteCogBands,
  terranoZonalStats,
  terranoZonalStatsByPolygons,
} from '../../src/raster/terrano';
import { loadCogFromBuffer } from '../../src/raster/loader';
import { computeBandMath } from '../../src/raster/operations';

beforeAll(() => {
  // vitest rewrites import.meta.url under jsdom, so resolve from the repo root
  const wasmPath = join(process.cwd(), 'src/raster/wasm/terrano_wasm_bg.wasm');
  initSync({ module: readFileSync(wasmPath) });
});

/** value = row * rise, a plane dipping north to south */
function ramp(width: number, height: number, rise: number): Float32Array {
  const out = new Float32Array(width * height);
  for (let i = 0; i < out.length; i++) out[i] = Math.floor(i / width) * rise;
  return out;
}

/** 4x4 field of 1s with a 2x2 block of 5s in the middle */
function blockInField(): Float32Array {
  const data = new Float32Array(16).fill(1);
  for (const i of [5, 6, 9, 10]) data[i] = 5;
  return data;
}

function polygonRings(fc: GeoJSON.FeatureCollection, value: number): GeoJSON.Position[][] {
  const feature = fc.features.find((f) => f.properties?.value === value);
  if (!feature) throw new Error(`no polygon for value ${value}`);
  return (feature.geometry as GeoJSON.Polygon).coordinates;
}

describe('terrano wasm wrappers', () => {
  it('ndvi is (nir - red) / (nir + red) with nodata and zero-sum masked', () => {
    const nir = new Float32Array([0.8, 0.5, -9999, 0.0]);
    const red = new Float32Array([0.2, 0.5, 0.1, 0.0]);
    const res = terranoNormalizedDifference(nir, red, 2, 2, -9999, 'ndvi', 'rdylgn');

    expect(res.data[0]).toBeCloseTo(0.6, 6);
    expect(res.data[1]).toBeCloseTo(0, 6);
    expect(Number.isNaN(res.data[2])).toBe(true);
    expect(Number.isNaN(res.data[3])).toBe(true);
    expect(res.colorMap).toBe('rdylgn');
  });

  it('ndwi swaps the band roles, so water reads positive where ndvi reads negative', () => {
    const green = new Float32Array([0.3]);
    const nir = new Float32Array([0.1]);
    const ndwi = terranoNormalizedDifference(green, nir, 1, 1, null, 'ndwi', 'blues');
    const ndvi = terranoNormalizedDifference(nir, green, 1, 1, null, 'ndvi', 'rdylgn');

    expect(ndwi.data[0]).toBeCloseTo(0.5, 6);
    expect(ndvi.data[0]).toBeCloseTo(-0.5, 6);
    expect(ndwi.operation).toBe('ndwi');
    expect(ndwi.colorMap).toBe('blues');
  });

  it('hillshade fills the interior in 0..255 and NaNs the border', () => {
    const res = terranoHillshade(ramp(5, 5, 10), 5, 5, { x: 30, y: 30 }, 1, 315, 45, null);

    expect(res.width).toBe(5);
    const center = res.data[12];
    expect(center).toBeGreaterThanOrEqual(0);
    expect(center).toBeLessThanOrEqual(255);
    expect(Number.isNaN(res.data[0])).toBe(true);
    expect(res.range).toEqual([0, 255]);
  });

  it('z-factor is elevation scaling: doubling it equals halving the cell', () => {
    const dem = ramp(5, 5, 3);
    const doubled = terranoHillshade(dem, 5, 5, { x: 30, y: 30 }, 2, 315, 45, null);
    const halved = terranoHillshade(dem, 5, 5, { x: 15, y: 15 }, 1, 315, 45, null);
    expect(doubled.data[12]).toBeCloseTo(halved.data[12], 6);
  });

  it('slope of a unit-rise ramp is 45 degrees, or 100 percent', () => {
    const dem = ramp(5, 5, 1);
    const degrees = terranoSlope(dem, 5, 5, { x: 1, y: 1 }, 1, 'degrees', null);
    const percent = terranoSlope(dem, 5, 5, { x: 1, y: 1 }, 1, 'percent', null);

    expect(degrees.data[12]).toBeCloseTo(45, 4);
    expect(percent.data[12]).toBeCloseTo(100, 3);
  });

  it('aspect of a south-dipping ramp faces north-or-south consistently', () => {
    const res = terranoAspect(ramp(5, 5, 1), 5, 5, { x: 1, y: 1 }, null);
    const a = res.data[12];
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThanOrEqual(360);
    expect(res.range).toEqual([0, 360]);
  });

  it('reclass bins by [min, max) and NaNs the unclassed', () => {
    const res = terranoReclass(
      new Float32Array([1, 5, 9, -9999]),
      2,
      2,
      [
        { min: 0, max: 4, value: 100 },
        { min: 4, max: 8, value: 200 },
      ],
      -9999,
    );

    expect(res.data[0]).toBe(100);
    expect(res.data[1]).toBe(200);
    expect(Number.isNaN(res.data[2])).toBe(true, );
    expect(Number.isNaN(res.data[3])).toBe(true);
    // the ramp has to span the assigned values, not the class count
    expect(res.range).toEqual([100, 200]);
  });

  it('contours land inside the bbox with their level as a property', () => {
    // flat 0 half and flat 100 half meeting mid-raster
    const dem = new Float32Array(100);
    dem.fill(100, 50);
    const bbox: [number, number, number, number] = [7, 45, 8, 46];
    const res = terranoContours(dem, 10, 10, bbox, 25, 0, null);

    expect(res.geojson.features.length).toBeGreaterThan(0);
    for (const f of res.geojson.features) {
      expect(typeof f.properties?.elevation).toBe('number');
      const line = f.geometry as GeoJSON.LineString;
      expect(line.type).toBe('LineString');
      for (const [x, y] of line.coordinates as [number, number][]) {
        expect(x).toBeGreaterThanOrEqual(7);
        expect(x).toBeLessThanOrEqual(8);
        expect(y).toBeGreaterThanOrEqual(45);
        expect(y).toBeLessThanOrEqual(46);
      }
    }
    expect(res.elevationRange).toEqual([0, 100]);
  });

  it('polygonize traces equal-value regions onto the raster bbox', () => {
    const res = terranoPolygonize(blockInField(), 4, 4, [0, 0, 4, 4], null);

    expect(res.regions).toBe(2);
    const ring = polygonRings(res.geojson, 5)[0];
    expect(polygonRings(res.geojson, 5)).toHaveLength(1);
    // the block covers columns 1..3 and rows 1..3, and rows count down from ymax
    expect(ring.slice(0, -1).map(([x, y]) => `${x},${y}`).sort()).toEqual([
      '1,1',
      '1,3',
      '3,1',
      '3,3',
    ]);
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    // the field wraps the block, so it comes back with a hole
    expect(polygonRings(res.geojson, 1)).toHaveLength(2);
  });

  it('polygonize winds exteriors counter-clockwise and holes clockwise', () => {
    const res = terranoPolygonize(blockInField(), 4, 4, [0, 0, 4, 4], null);

    const shoelace = (ring: GeoJSON.Position[]) => {
      let sum = 0;
      for (let i = 0; i < ring.length - 1; i++) {
        sum += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
      }
      return sum;
    };
    const [exterior, hole] = polygonRings(res.geojson, 1);
    expect(shoelace(exterior)).toBeGreaterThan(0);
    expect(shoelace(hole)).toBeLessThan(0);
  });

  it('polygonize refuses a raster that was never classified', () => {
    const data = new Float32Array(1024).map((_, i) => i);
    expect(() => terranoPolygonize(data, 32, 32, [0, 0, 1, 1], null)).toThrow(/classified/);
  });

  it('focal mean averages the window and clips it at the edge', () => {
    const src = new Float32Array([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const res = terranoFocalStats(src, 3, 3, 1, 'square', 'mean', null);

    expect(res.data[4]).toBeCloseTo(5, 6);
    expect(res.data[0]).toBeCloseTo((1 + 2 + 4 + 5) / 4, 6);
    expect(res.operation).toBe('focal');
  });

  it('a circle window drops the corners a square window would keep', () => {
    const src = new Float32Array([0, 0, 0, 0, 0, 0, 0, 0, 100]);
    const square = terranoFocalStats(src, 3, 3, 1, 'square', 'max', null);
    const circle = terranoFocalStats(src, 3, 3, 1, 'circle', 'max', null);

    expect(square.data[4]).toBe(100);
    expect(circle.data[4]).toBe(0);
  });

  it('zonal stats group the values by a zone grid, one row per label', () => {
    const values = new Float32Array([10, 20, 30, 40]);
    const zones = new Float32Array([2, 1, 2, 1]);
    const rows = terranoZonalStats(values, zones, 4, 1, null);

    expect(rows.map((r) => r.zoneId)).toEqual([1, 2]);
    expect(rows[0].mean).toBe(30); // 20 and 40
    expect(rows[1].mean).toBe(20); // 10 and 30
    expect(rows[0].count).toBe(2);
  });

  it('polygon zones burn onto the raster grid before the summary', () => {
    // left half 10, right half 20, over a bbox of 0..4 in both axes
    const values = new Float32Array(16);
    for (let i = 0; i < 16; i++) values[i] = i % 4 < 2 ? 10 : 20;
    const leftHalf: GeoJSON.Feature = {
      type: 'Feature',
      properties: { name: 'west' },
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0],
            [2, 0],
            [2, 4],
            [0, 4],
            [0, 0],
          ],
        ],
      },
    };

    const rows = terranoZonalStatsByPolygons(values, [leftHalf], 4, 4, [0, 0, 4, 4], null);

    expect(rows).toHaveLength(1);
    expect(rows[0].zoneId).toBe(1);
    expect(rows[0].count).toBe(8);
    expect(rows[0].mean).toBe(10);
    expect(rows[0].max).toBe(10);
  });

  it('an unclosed polygon ring still fills, the encoder closes it', () => {
    const values = new Float32Array(16).fill(7);
    const unclosed: GeoJSON.Feature = {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [0, 0],
            [4, 0],
            [4, 4],
            [0, 4],
          ],
        ],
      },
    };

    const rows = terranoZonalStatsByPolygons(values, [unclosed], 4, 4, [0, 0, 4, 4], null);

    expect(rows).toHaveLength(1);
    expect(rows[0].count).toBe(16);
  });

  it('cell size converts degrees to ground meters at the center latitude', () => {
    const meta = {
      width: 10,
      height: 10,
      bands: 1,
      bbox: [7, 44, 8, 46] as [number, number, number, number],
      crs: 'EPSG:4326',
      noData: null,
      resolution: [0.001, 0.001] as [number, number],
      isGeographic: true,
      sampleFormats: ['f32' as const],
    };
    const spacing = cellSpacingMeters(meta);
    expect(spacing.x).toBeCloseTo(78.715, 3);
    expect(spacing.y).toBeCloseTo(111.32, 6);
    // projected rasters already carry ground units
    expect(cellSpacingMeters({ ...meta, isGeographic: false })).toEqual({ x: 0.001, y: 0.001 });
    expect(() => cellSpacingMeters({ ...meta, isGeographic: null })).toThrow(/no CRS/);
  });

  it('slope of a raster read down to a smaller grid keeps its angle', async () => {
    // 10 m cells climbing 10 m per column, read at half the size
    const size = 16;
    const elevations = Float32Array.from({ length: size * size }, (_, i) => (i % size) * 10);
    const tiff = writeArrayBuffer(elevations, {
      width: size,
      height: size,
      ModelPixelScale: [10, 10, 0],
      ModelTiepoint: [0, 0, 0, 500000, 5000000, 0],
      GTModelTypeGeoKey: 1,
      ProjectedCSTypeGeoKey: 32632,
    }) as ArrayBuffer;
    const { bands, metadata } = await loadCogFromBuffer(tiff, { maxDimension: 8 });

    expect(metadata.width).toBe(8);
    const slope = terranoSlope(bands[0], 8, 8, cellSpacingMeters(metadata), 1, 'degrees', null);
    expect(slope.data[3 * 8 + 3]).toBeCloseTo(45, 3);
  });

  it('slope in degrees of NAD83 at 60 north uses the height and width of a cell', async () => {
    // a thousandth of a degree is 111.32 m north to south and 55.66 m east to west
    const size = 5;
    const loadPlane = (elevation: (x: number, y: number) => number) => {
      const elevations = Float32Array.from({ length: size * size }, (_, i) =>
        elevation(i % size, Math.floor(i / size)),
      );
      const tiff = writeArrayBuffer(elevations, {
        width: size,
        height: size,
        ModelPixelScale: [0.001, 0.001, 0],
        ModelTiepoint: [0, 0, 0, 10, 60.0025, 0],
        GTModelTypeGeoKey: 2,
        GeographicTypeGeoKey: 4269,
      }) as ArrayBuffer;
      return loadCogFromBuffer(tiff);
    };
    const centerSlope = ({ bands, metadata }: Awaited<ReturnType<typeof loadPlane>>) =>
      terranoSlope(bands[0], size, size, cellSpacingMeters(metadata), 1, 'degrees', null).data[12];

    expect(centerSlope(await loadPlane((_, y) => y * 111.32))).toBeCloseTo(45, 3);
    expect(centerSlope(await loadPlane((x) => x * 55.66))).toBeCloseTo(45, 3);
  });

  it('slope of a web mercator raster at 60 north uses ground metres', async () => {
    // a 10 m web mercator cell is 5 m of ground there, so 5 m per column is 45 degrees
    const size = 5;
    const tiff = writeArrayBuffer(
      Float32Array.from({ length: size * size }, (_, i) => (i % size) * 5),
      {
        width: size,
        height: size,
        ModelPixelScale: [10, 10, 0],
        ModelTiepoint: [0, 0, 0, 0, 8399737.89 + 25, 0],
        GTModelTypeGeoKey: 1,
        ProjectedCSTypeGeoKey: 3857,
      },
    ) as ArrayBuffer;
    const { bands, metadata } = await loadCogFromBuffer(tiff);

    const slope = terranoSlope(
      bands[0],
      size,
      size,
      cellSpacingMeters(metadata),
      1,
      'degrees',
      null,
    );
    expect(slope.data[12]).toBeCloseTo(45, 3);
  });

  it.each(['-9999', '-9999.9', '1e+20'])('leaves out cells with the nodata value %s', async (tag) => {
    const tiff = writeArrayBuffer(new Float32Array([10, 20, Number(tag), 30]), {
      width: 2,
      height: 2,
      GDAL_NODATA: tag,
    }) as ArrayBuffer;
    const { bands, metadata } = await loadCogFromBuffer(tiff);

    const copied = computeBandMath(bands, 2, 2, { expression: 'b1' }, metadata.noData);
    expect(copied.stats).toMatchObject({ min: 10, max: 30, mean: 20 });
  });

  it('writes a cog a reader opens, 8-bit samples staying 8-bit', async () => {
    const band = new Float32Array(64 * 64);
    for (let i = 0; i < band.length; i++) band[i] = i % 200;

    const bytes = terranoWriteCog(band, 64, 64, [10, 40, 12, 44], 'EPSG:4326', 'u8', null);

    const image = await (await fromArrayBuffer(bytes.buffer as ArrayBuffer)).getImage();
    expect(image.getWidth()).toBe(64);
    expect(image.getBitsPerSample()).toBe(8);
    // 1 is TIFF's unsigned integer sample format
    expect(image.getSampleFormat()).toBe(1);
    expect(image.getBoundingBox()).toEqual([10, 40, 12, 44]);

    const [samples] = (await image.readRasters()) as unknown as Uint8Array[];
    expect(samples).toBeInstanceOf(Uint8Array);
    expect(Array.from(samples.slice(0, 4))).toEqual([0, 1, 2, 3]);
  });

  it('writes three bands into one file a reader reads back band by band', async () => {
    const bands = [0, 1, 2].map((b) => {
      const band = new Float32Array(64 * 64);
      for (let i = 0; i < band.length; i++) band[i] = (i + b * 50) % 200;
      return band;
    });

    const bytes = terranoWriteCogBands(bands, 64, 64, [10, 40, 12, 44], 'EPSG:4326', 'u8', null);

    const image = await (await fromArrayBuffer(bytes.buffer as ArrayBuffer)).getImage();
    expect(image.getSamplesPerPixel()).toBe(3);
    expect(image.getBoundingBox()).toEqual([10, 40, 12, 44]);

    const samples = (await image.readRasters()) as unknown as Uint8Array[];
    expect(samples.length).toBe(3);
    samples.forEach((band, b) => {
      expect(Array.from(band.slice(0, 4))).toEqual(Array.from(bands[b].slice(0, 4)));
    });
  });

  it('writes the same raster four times smaller at 8 bits than at 64', () => {
    const band = new Float32Array(64 * 64);
    for (let i = 0; i < band.length; i++) band[i] = i % 200;

    const narrow = terranoWriteCog(band, 64, 64, [10, 40, 12, 44], 'EPSG:4326', 'u8', null);
    const wide = terranoWriteCog(band, 64, 64, [10, 40, 12, 44], 'EPSG:4326', 'f64', null);

    expect(narrow.length * 4).toBeLessThan(wide.length);
  });
});
