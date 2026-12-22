import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { columnKinds } from '../../src/toolbox/columns';
import { layerStatistics, type StatisticsOptions } from '../../src/toolbox/statistics';
import { initSync as initStatistics } from '../../src/toolbox/statistics-wasm/nubis_statistics_wasm';
import { initSync as initTopoi } from '../../src/toolbox/wasm/topoi_wasm';
import { georgiaCounties } from '../georgia';

beforeAll(() => {
  const bytes = (path: string) => readFileSync(join(process.cwd(), 'src/toolbox', path));
  initTopoi({ module: bytes('wasm/topoi_wasm_bg.wasm') });
  initStatistics({ module: bytes('statistics-wasm/nubis_statistics_wasm_bg.wasm') });
});

const collection = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features,
});

const EDUCATION: StatisticsOptions = {
  method: 'ols',
  neighbours: { nearest: 8 },
  dependent: { name: 'PctBach', kind: 'number' },
  explanatory: ['PctRural', 'PctPov', 'PctBlack'].map((name) => ({ name, kind: 'number' })),
};

const clusters = (method: 'morans_i' | 'local_morans_i' | 'getis_ord_gi_star'): StatisticsOptions => ({
  method,
  neighbours: { nearest: 8 },
  value: { name: 'PctBach', kind: 'number' },
});

const county = (result: GeoJSON.FeatureCollection, key: number) =>
  result.features.find((feature) => feature.properties?.AreaKey === key)?.properties;

function olsReport(features: GeoJSON.Feature[], options = EDUCATION) {
  const { report } = layerStatistics(collection(features), options);
  if (report.method !== 'ols') throw new Error('not an ols report');
  return report;
}

describe('statistics of the Georgia counties', () => {
  it('fits the published regression and tests its residuals like spreg', () => {
    const report = olsReport(georgiaCounties());
    const expected = [23.854615, -0.111395, -0.345778, 0.058331];
    report.variables.forEach((variable, index) => {
      expect(variable.coefficient).toBeCloseTo(expected[index], 6);
    });
    expect(report.aicc).toBeCloseTo(908.319245, 5);
    expect(report.residual_moran.i).toBeCloseTo(0.0916356, 7);
    expect(report.residual_moran.p).toBeCloseTo(0.0032189, 7);
  });

  it('gives the Moran, LISA and hot spot values of esda', () => {
    const counties = collection(georgiaCounties());

    const { geojson: unchanged, report } = layerStatistics(counties, clusters('morans_i'));
    expect(unchanged).toEqual(counties);
    expect(report).toMatchObject({ method: 'morans_i', feature_count: 159 });
    expect(report.method === 'morans_i' && report.moran.z).toBeCloseTo(5.619963, 6);

    const local = layerStatistics(counties, clusters('local_morans_i'));
    expect(local.report).toMatchObject({ high_high_count: 8, low_high_count: 2 });
    expect(county(local.geojson, 13089)?.local_moran_class).toBe('high-high');
    expect(county(local.geojson, 13001)?.local_moran_class).toBeNull();
    expect(county(local.geojson, 13001)?.local_moran_i).toBeCloseTo(0.2494556, 7);

    const hot = layerStatistics(counties, clusters('getis_ord_gi_star'));
    expect(hot.report).toMatchObject({ hot_spot_count: 10, cold_spot_count: 0 });
    expect(county(hot.geojson, 13089)?.gi_star_significant_z).toBeCloseTo(5.46829, 5);
    expect(county(hot.geojson, 13001)?.gi_star_z).toBeCloseTo(-1.585782, 6);
  });
});

describe('the rows of a layer', () => {
  it('keeps a feature with a missing value and gives it null results', () => {
    const counties = georgiaCounties();
    counties[3].properties.PctPov = null as unknown as number;
    const { geojson, report } = layerStatistics(collection(counties), EDUCATION);

    expect(report).toMatchObject({ feature_count: 158, left_out_count: 1 });
    expect(geojson.features).toHaveLength(159);
    expect(geojson.features[3].geometry).toEqual(counties[3].geometry);
    expect(geojson.features[3].properties?.ols_residual).toBeNull();
    const { PctBach, ols_predicted, ols_residual } = geojson.features[4].properties ?? {};
    expect(ols_predicted + ols_residual).toBeCloseTo(PctBach, 9);
  });

  it('places polygons at their centroids and leaves out the ones with no location', () => {
    const triangles = georgiaCounties().map((feature): GeoJSON.Feature => {
      const [x, y] = feature.geometry.coordinates;
      const ring = [
        [x - 0.02, y - 0.01],
        [x + 0.02, y - 0.01],
        [x, y + 0.02],
        [x - 0.02, y - 0.01],
      ];
      return { ...feature, geometry: { type: 'Polygon', coordinates: [ring] } };
    });
    expect(olsReport(triangles).residual_moran.i).toBeCloseTo(0.0916356, 7);

    const nowhere = { ...triangles[0], geometry: null } as unknown as GeoJSON.Feature;
    const points = georgiaCounties().slice(1);
    const mixed = olsReport([nowhere, ...triangles.slice(1)]);
    expect(mixed.left_out_count).toBe(1);
    expect(mixed.residual_moran.i).toBeCloseTo(olsReport(points).residual_moran.i, 7);
  });

  it('reads text and picked codes as categories', () => {
    const counties = georgiaCounties().map((feature) => ({
      ...feature,
      properties: { ...feature.properties, zone: feature.properties.Latitude > 33 ? 'north' : 'south' },
    }));
    const { variables, category_references } = olsReport(counties, {
      ...EDUCATION,
      explanatory: [{ name: 'zone', kind: 'category' }],
    });
    expect(variables[1].name).toBe('zone: north');
    expect(category_references).toEqual([{ column: 'zone', reference: 'south' }]);
  });
});

describe('the kind of a column', () => {
  it('is number only when every value is, and leaves out map style and empty columns', () => {
    const point = (properties: GeoJSON.GeoJsonProperties): GeoJSON.Feature => ({
      type: 'Feature',
      properties,
      geometry: { type: 'Point', coordinates: [0, 0] },
    });
    const kinds = columnKinds(
      collection([
        point({ rate: 1, code: 7, empty: null, 'marker-color': '#fff', flag: true }),
        point({ rate: null, code: 'x', empty: null, flag: false }),
      ]),
    );
    expect(Object.fromEntries(kinds)).toEqual({ rate: 'number', code: 'category', flag: 'category' });
  });
});
