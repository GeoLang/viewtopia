import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CzmlDataSource, type Viewer } from 'cesium';

const importVectorFiles = vi.hoisted(() => vi.fn());
vi.mock('../../src/duckdb/importVector', () => ({ importVectorFiles }));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

import { importFiles, type ImportStatus } from '../../src/lib/importFiles';
import { initSync } from '../../src/overlay/wasm/projicio_wasm';
import { setActiveCesiumViewer } from '../../src/viewer/registry';

beforeAll(() => {
  const wasmPath = join(process.cwd(), 'src/overlay/wasm/projicio_wasm_bg.wasm');
  initSync({ module: readFileSync(wasmPath) });
});

beforeEach(() => importVectorFiles.mockReset());

function feature(
  geometry: GeoJSON.Geometry,
  properties: Record<string, unknown> = {},
): GeoJSON.Feature {
  return { type: 'Feature', geometry, properties };
}

const point = (...coordinates: number[]): GeoJSON.Geometry => ({ type: 'Point', coordinates });

function collection(features: GeoJSON.Feature[], crsName?: string) {
  const crs = crsName ? { crs: { type: 'name', properties: { name: crsName } } } : {};
  return { type: 'FeatureCollection' as const, ...crs, features };
}

async function importCollection(geojson: object) {
  return importNamed(new File([JSON.stringify(geojson)], 'sites.geojson'));
}

async function importNamed(file: File) {
  const drawn: GeoJSON.FeatureCollection[] = [];
  let status: ImportStatus | null = null;
  await importFiles(
    [file],
    (_name, geojson) => drawn.push(geojson),
    (reported) => {
      status = reported;
    },
  );
  return { drawn, status: status as ImportStatus | null };
}

describe('importing features that are not in longitude and latitude', () => {
  it('converts a GeoJSON whose crs is projected', async () => {
    // spherical mercator of -79.38, 43.65 and -79.5, 43.8, R = 6378137
    const line: GeoJSON.Geometry = {
      type: 'LineString',
      coordinates: [
        [-8836541.179170055, 5411437.673564396, 76],
        [-8849899.51806525, 5434543.708480056, 80],
      ],
    };
    const { drawn, status } = await importCollection(
      collection(
        [feature({ type: 'GeometryCollection', geometries: [line] }, { name: 'walk' })],
        'urn:ogc:def:crs:EPSG::3857',
      ),
    );

    expect(status).toEqual({ text: 'sites.geojson: 1 features', failed: false });
    expect(drawn[0]).not.toHaveProperty('crs');
    expect(drawn[0].features[0].properties).toEqual({ name: 'walk' });
    const [geometry] = (drawn[0].features[0].geometry as GeoJSON.GeometryCollection).geometries;
    const [first, second] = (geometry as GeoJSON.LineString).coordinates;
    expect(first[0]).toBeCloseTo(-79.38, 7);
    expect(first[1]).toBeCloseTo(43.65, 7);
    expect(first[2]).toBe(76);
    expect(second[0]).toBeCloseTo(-79.5, 7);
    expect(second[1]).toBeCloseTo(43.8, 7);
  });

  it.each(['urn:ogc:def:crs:OGC:1.3:CRS84', 'urn:ogc:def:crs:EPSG::4326', 'EPSG:4326'])(
    'leaves coordinates in %s alone',
    async (crsName) => {
      const { drawn } = await importCollection(
        collection([feature(point(-79.38, 43.65))], crsName),
      );
      expect(drawn[0].features[0].geometry).toEqual(point(-79.38, 43.65));
    },
  );

  it('refuses a crs it cannot read', async () => {
    const { drawn, status } = await importCollection(
      collection([feature(point(10, 10))], 'EPSG:999999'),
    );
    expect(drawn).toEqual([]);
    expect(status?.failed).toBe(true);
    expect(status?.text).toContain('could not convert from EPSG:999999');
  });

  it('counts only the features it draws', async () => {
    const { drawn, status } = await importCollection(
      collection([feature(point(-79.38, 43.65)), feature(point(630644, 4834275))]),
    );
    expect(drawn[0].features).toHaveLength(1);
    expect(status?.text).toBe(
      'sites.geojson: 1 features, 1 feature with no valid longitude and latitude left out',
    );
  });

  it('fails when nothing can be drawn', async () => {
    const { drawn, status } = await importCollection(
      collection([feature(point(630644, 4834275))]),
    );
    expect(drawn).toEqual([]);
    expect(status?.failed).toBe(true);
    expect(status?.text).toContain('no feature has a valid longitude and latitude');
  });

  it('reports a vector layer it cannot draw and keeps the others', async () => {
    importVectorFiles.mockResolvedValue({
      layers: [
        { name: 'metres', tableName: 'metres', geojson: collection([feature(point(630644, 4834275))]) },
        { name: 'degrees', tableName: 'degrees', geojson: collection([feature(point(-79.38, 43.65))]) },
      ],
      problems: [],
    });
    const { drawn, status } = await importNamed(new File(['x'], 'sites.gpkg'));
    expect(drawn).toHaveLength(1);
    expect(status).toEqual({ text: 'degrees: 1 features', failed: false });

    importVectorFiles.mockResolvedValue({
      layers: [
        { name: 'metres', tableName: 'metres', geojson: collection([feature(point(630644, 4834275))]) },
      ],
      problems: [],
    });
    const failed = await importNamed(new File(['x'], 'sites.gpkg'));
    expect(failed.drawn).toEqual([]);
    expect(failed.status?.failed).toBe(true);
  });
});

describe('importing dated features with the Cesium globe on screen', () => {
  const addToGlobe = vi.fn();

  beforeEach(() => {
    addToGlobe.mockClear();
    vi.spyOn(CzmlDataSource, 'load').mockResolvedValue({} as CzmlDataSource);
    setActiveCesiumViewer({
      isDestroyed: () => false,
      dataSources: { add: addToGlobe },
    } as unknown as Viewer);
  });

  afterEach(() => {
    setActiveCesiumViewer(null);
    vi.restoreAllMocks();
  });

  it('draws dated polygons whole and puts none on the timeline', async () => {
    const parcel = feature(
      {
        type: 'Polygon',
        coordinates: [
          [
            [-79.4, 43.6],
            [-79.3, 43.6],
            [-79.3, 43.7],
            [-79.4, 43.6],
          ],
        ],
      },
      { date: '2024-03-01', owner: 'City' },
    );

    const { drawn, status } = await importCollection(collection([parcel]));

    expect(drawn).toEqual([collection([parcel])]);
    expect(addToGlobe).not.toHaveBeenCalled();
    expect(status?.text).toBe('sites.geojson: 1 features');
  });

  it('keeps dated points as a layer beside the timeline', async () => {
    const pings = [
      feature(point(-79.38, 43.65), { name: 'first', timestamp: '2024-03-01T00:00:00Z' }),
      feature(point(-79.39, 43.66), { name: 'undated' }),
    ];

    const { drawn, status } = await importCollection(collection(pings));

    expect(drawn).toEqual([collection(pings)]);
    expect(addToGlobe).toHaveBeenCalledTimes(1);
    expect(status?.text).toBe('sites.geojson: 2 features, 1 on the timeline');
  });
});
