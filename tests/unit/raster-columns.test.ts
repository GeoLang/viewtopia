import { afterEach, describe, expect, it, vi } from 'vitest';
import { layerCsv } from '../../src/features/attributes/DownloadLayerMenu';
import { withRasterColumns } from '../../src/features/rasterValues/rasterColumns';
import type { AreaGeometry, LonLat, Statistic } from '../../src/features/rasterValues/rasterValues';

const square = (west: number): GeoJSON.Polygon => ({
  type: 'Polygon',
  coordinates: [[[west, 0], [west + 1, 0], [west + 1, 1], [west, 1], [west, 0]]],
});
const feature = (geometry: GeoJSON.Geometry, properties: GeoJSON.GeoJsonProperties): GeoJSON.Feature => ({
  type: 'Feature',
  geometry,
  properties,
});
const point = (longitude: number, properties: GeoJSON.GeoJsonProperties) =>
  feature({ type: 'Point', coordinates: [longitude, 0] }, properties);
const layer = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });

interface Sent {
  raster: unknown;
  points?: LonLat[];
  polygons?: AreaGeometry[];
}

function serve(answer: (sent: Sent) => { status?: number; body: unknown }): Sent[] {
  const requests: Sent[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: RequestInit) => {
      const sent = JSON.parse(String(init.body)) as Sent;
      requests.push(sent);
      const { status = 200, body } = answer(sent);
      return new Response(JSON.stringify(body), { status });
    }),
  );
  return requests;
}

const run = (
  geojson: GeoJSON.FeatureCollection,
  rasters: { name: string; input: 'terrain' | { asset: string } }[],
  statistics: Statistic[] = [],
) =>
  withRasterColumns({ geojson, rasters, statistics, signal: new AbortController().signal, onProgress: () => {} });

afterEach(() => vi.unstubAllGlobals());

describe('raster values as columns of a layer', () => {
  it('adds a column for each raster and band and keeps the attributes', async () => {
    serve(({ raster, points }) =>
      raster === 'terrain'
        ? { body: { bands: [1], values: points?.map(([longitude]) => [longitude * 100]) } }
        : { body: { bands: [1, 2], values: [[5, 6], null] } },
    );
    const wells = layer([point(1, { id: 'a', terrain: 'hill' }), point(2, { id: 'b' })]);
    const { geojson, columns, featuresWithoutValue } = await run(wells, [
      { name: 'terrain', input: 'terrain' },
      { name: 'Soil map (2024).tif', input: { asset: 'x' } },
    ]);
    expect(columns).toEqual(['terrain_2', 'Soil_map_2024_b1', 'Soil_map_2024_b2']);
    expect(geojson.features.map(({ properties }) => properties)).toEqual([
      { id: 'a', terrain: 'hill', terrain_2: 100, Soil_map_2024_b1: 5, Soil_map_2024_b2: 6 },
      { id: 'b', terrain_2: 200, Soil_map_2024_b1: null, Soil_map_2024_b2: null },
    ]);
    expect(featuresWithoutValue).toBe(0);
    expect(layerCsv(geojson).split('\r\n')[2]).toBe('2,0,b,,200,,');
  });

  it('puts the statistics of a polygon on that polygon when a part was too large', async () => {
    const requests = serve(({ polygons = [] }) =>
      polygons.length > 1
        ? { status: 413, body: { error: 'too many' } }
        : {
            body: {
              bands: [1],
              polygons: polygons.map(({ coordinates }) => {
                const west = (coordinates as number[][][])[0][0][0];
                return [west === 30 ? { count: 0, mean: null } : { count: 4, mean: west + 0.4028417306 }];
              }),
            },
          },
    );
    const parcels = layer([
      feature(square(10), { parcel: 1 }),
      feature({ type: 'LineString', coordinates: [[0, 0], [1, 1]] }, { parcel: 2 }),
      feature(square(20), { parcel: 3 }),
      feature(square(30), { parcel: 4 }),
    ]);
    const result = await run(parcels, [{ name: 'dem.tif', input: { asset: 'x' } }], ['count', 'mean']);
    expect(result.geojson.features.map(({ properties }) => properties)).toEqual([
      { parcel: 1, dem_count: 4, dem_mean: 10.40284173 },
      { parcel: 2, dem_count: null, dem_mean: null },
      { parcel: 3, dem_count: 4, dem_mean: 20.40284173 },
      { parcel: 4, dem_count: 0, dem_mean: null },
    ]);
    expect(result.featuresWithoutValue).toBe(2);
    expect(requests.map(({ polygons }) => polygons?.length)).toEqual([3, 2, 1, 1, 1]);
  });

  it('shows the text of a refusal of one polygon', async () => {
    serve(() => ({ status: 413, body: { error: 'polygons 1 to 1 need 900 million values' } }));
    await expect(
      run(layer([feature(square(1), {})]), [{ name: 'dem', input: { asset: 'x' } }], ['mean']),
    ).rejects.toThrow('need 900 million values');
  });

  it('sends a layer past the limit of a request in parts', async () => {
    const requests = serve(({ points = [] }) => ({ body: { bands: [1], values: points.map(([x]) => [x]) } }));
    const many = layer(Array.from({ length: 10_001 }, (_, index) => point(index / 100, {})));
    const { geojson } = await run(many, [{ name: 'dem', input: 'terrain' }]);
    expect(requests.map(({ points }) => points?.length)).toEqual([10_000, 1]);
    expect(geojson.features[10_000].properties).toEqual({ dem: 100 });
  });
});
