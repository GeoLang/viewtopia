import type { ColumnKind } from './columns';
import { runStatistics } from './statistics-wasm/nubis_statistics_wasm';
import { topoiCentroid } from './topoi';

type Fc = GeoJSON.FeatureCollection;

export type NeighbourRule = { nearest: number } | { within: number };

export interface StatisticsColumn {
  name: string;
  kind: ColumnKind;
}

export type StatisticsOptions =
  | {
      method: 'ols';
      neighbours: NeighbourRule;
      dependent: StatisticsColumn;
      explanatory: StatisticsColumn[];
    }
  | {
      method: 'morans_i' | 'local_morans_i' | 'getis_ord_gi_star';
      neighbours: NeighbourRule;
      value: StatisticsColumn;
    };

export interface MoranTest {
  i: number;
  expected: number;
  z: number;
  p: number;
}

interface FeatureCounts {
  feature_count: number;
  left_out_count: number;
}

export interface OlsReport extends FeatureCounts {
  method: 'ols';
  dependent: string;
  variables: {
    name: string;
    coefficient: number;
    standard_error: number;
    p: number;
    robust_p: number | null;
    vif: number | null;
  }[];
  category_references: { column: string; reference: string }[];
  r_squared: number;
  adjusted_r_squared: number;
  f: number;
  f_p: number;
  aicc: number;
  jarque_bera: number;
  jarque_bera_p: number;
  koenker: number;
  koenker_p: number;
  residual_moran: MoranTest;
}

export interface MoranReport extends FeatureCounts {
  method: 'morans_i';
  value: string;
  moran: MoranTest;
}

export interface LocalMoranReport extends FeatureCounts {
  method: 'local_morans_i';
  value: string;
  uncorrected_significant_count: number;
  high_high_count: number;
  low_low_count: number;
  high_low_count: number;
  low_high_count: number;
}

export interface HotSpotReport extends FeatureCounts {
  method: 'getis_ord_gi_star';
  value: string;
  uncorrected_significant_count: number;
  hot_spot_count: number;
  cold_spot_count: number;
}

export type StatisticsReport = OlsReport | MoranReport | LocalMoranReport | HotSpotReport;

export interface StatisticsResult {
  geojson: Fc;
  report: StatisticsReport;
}

function featureCoordinates(collection: Fc): (number[] | null)[] {
  const coordinates = collection.features.map((feature) =>
    feature.geometry?.type === 'Point' ? feature.geometry.coordinates.slice(0, 2) : null,
  );
  // topoi drops features that have no centroid, so each one carries its row
  const shapes = collection.features.flatMap((feature, row) =>
    feature.geometry && feature.geometry.type !== 'Point'
      ? [{ ...feature, properties: { row } }]
      : [],
  );
  if (shapes.length === 0) return coordinates;
  for (const centroid of topoiCentroid({ type: 'FeatureCollection', features: shapes }).features) {
    coordinates[centroid.properties?.row] = (centroid.geometry as GeoJSON.Point).coordinates;
  }
  return coordinates;
}

function requestColumn(collection: Fc, { name, kind }: StatisticsColumn) {
  const values = collection.features.map((feature) => feature.properties?.[name] ?? null);
  if (kind === 'number') return { name, numbers: values };
  return { name, categories: values.map((value) => (value === null ? null : String(value))) };
}

export function layerStatistics(collection: Fc, options: StatisticsOptions): StatisticsResult {
  const columns =
    options.method === 'ols'
      ? {
          dependent: requestColumn(collection, options.dependent),
          explanatory: options.explanatory.map((column) => requestColumn(collection, column)),
        }
      : { value: requestColumn(collection, options.value) };
  const response = JSON.parse(
    runStatistics(
      JSON.stringify({
        method: options.method,
        neighbours: options.neighbours,
        locations: { coordinates: featureCoordinates(collection), distance: 'great_circle' },
        ...columns,
      }),
    ),
  ) as {
    columns: { name: string; values: (number | string | null)[] }[];
    report: StatisticsReport;
  };
  return {
    geojson: {
      ...collection,
      features: collection.features.map((feature, row) => ({
        ...feature,
        properties: {
          ...feature.properties,
          ...Object.fromEntries(response.columns.map(({ name, values }) => [name, values[row]])),
        },
      })),
    },
    report: response.report,
  };
}
