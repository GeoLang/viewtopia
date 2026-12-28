import type { LonLat } from '../rasterTools/rasterOps';
import {
  RasterValuesError,
  statisticsOfPolygons,
  valuesAtPoints,
  type AreaGeometry,
  type RasterInput,
  type Statistic,
} from './rasterValues';

export interface NamedRaster {
  name: string;
  input: RasterInput;
}

// limits of one request in tiletopia's raster_values.rs
const MOST_POINTS = 10_000;
const MOST_POLYGONS = 1_000;
const MOST_POSITIONS = 100_000;
const PAYLOAD_TOO_LARGE = 413;

const COLUMN_SUFFIX: Record<Statistic, string> = {
  count: 'count',
  mean: 'mean',
  minimum: 'min',
  maximum: 'max',
  sum: 'sum',
  standard_deviation: 'stddev',
  median: 'median',
  most_common: 'most_common',
};
const LONGEST_RASTER_PREFIX = 40;

const COMPUTED_STATISTICS: Statistic[] = ['mean', 'sum', 'standard_deviation'];

function statisticValue(statistic: Statistic, value: number | null | undefined): number | null {
  if (value === null || value === undefined) return null;
  return COMPUTED_STATISTICS.includes(statistic) ? Number(value.toPrecision(10)) : value;
}

interface Place<Geometry> {
  featureIndex: number;
  geometry: Geometry;
}

function pointPlaces(features: GeoJSON.Feature[]): Place<LonLat>[] {
  return features.flatMap(({ geometry }, featureIndex) => {
    if (geometry?.type === 'Point') {
      return [{ featureIndex, geometry: geometry.coordinates.slice(0, 2) as LonLat }];
    }
    if (geometry?.type === 'MultiPoint' && geometry.coordinates.length === 1) {
      return [{ featureIndex, geometry: geometry.coordinates[0].slice(0, 2) as LonLat }];
    }
    return [];
  });
}

function polygonPlaces(features: GeoJSON.Feature[]): Place<AreaGeometry>[] {
  return features.flatMap(({ geometry }, featureIndex) =>
    geometry?.type === 'Polygon' || geometry?.type === 'MultiPolygon'
      ? [{ featureIndex, geometry: { type: geometry.type, coordinates: geometry.coordinates } as AreaGeometry }]
      : [],
  );
}

export function placeCounts({ features }: GeoJSON.FeatureCollection) {
  return { points: pointPlaces(features).length, polygons: polygonPlaces(features).length };
}

function positionCount(area: AreaGeometry): number {
  const rings = area.type === 'Polygon' ? area.coordinates : area.coordinates.flat();
  return rings.reduce((sum, ring) => sum + ring.length, 0);
}

function polygonParts(places: Place<AreaGeometry>[]): Place<AreaGeometry>[][] {
  const parts: Place<AreaGeometry>[][] = [];
  let positions = Infinity;
  for (const place of places) {
    const added = positionCount(place.geometry);
    const last = parts.at(-1);
    if (last && last.length < MOST_POLYGONS && positions + added <= MOST_POSITIONS) {
      last.push(place);
      positions += added;
    } else {
      parts.push([place]);
      positions = added;
    }
  }
  return parts;
}

function pointParts(places: Place<LonLat>[]): Place<LonLat>[][] {
  return Array.from({ length: Math.ceil(places.length / MOST_POINTS) }, (_, part) =>
    places.slice(part * MOST_POINTS, (part + 1) * MOST_POINTS),
  );
}

function unusedName(name: string, taken: Set<string>): string {
  let unused = name;
  for (let copy = 2; taken.has(unused); copy += 1) unused = `${name}_${copy}`;
  taken.add(unused);
  return unused;
}

function columnPrefix(rasterName: string): string {
  const words = rasterName.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/[^\p{L}\p{N}]+/gu, '_');
  return words.replace(/^_+|_+$/g, '').slice(0, LONGEST_RASTER_PREFIX) || 'raster';
}

interface RowsOfPart {
  bands: number[];
  // by place, by band and by column of the band, null for a place outside the raster
  rows: ((number | null)[][] | null)[];
}

async function pointRows(raster: RasterInput, part: Place<LonLat>[], signal: AbortSignal): Promise<RowsOfPart> {
  const { bands, values } = await valuesAtPoints(raster, part.map(({ geometry }) => geometry), signal);
  return { bands, rows: values.map((ofBands) => ofBands?.map((value) => [value]) ?? null) };
}

async function polygonRows(
  raster: RasterInput,
  part: Place<AreaGeometry>[],
  statistics: Statistic[],
  signal: AbortSignal,
): Promise<RowsOfPart> {
  try {
    const areas = part.map(({ geometry }) => geometry);
    const { bands, polygons } = await statisticsOfPolygons(raster, areas, statistics, signal);
    const rows = polygons.map((ofBands) => ofBands.map((found) => statistics.map((name) => statisticValue(name, found[name]))));
    return { bands, rows };
  } catch (failure) {
    const isTooLarge = failure instanceof RasterValuesError && failure.status === PAYLOAD_TOO_LARGE;
    if (!isTooLarge || part.length === 1) throw failure;
    const middle = Math.ceil(part.length / 2);
    const first = await polygonRows(raster, part.slice(0, middle), statistics, signal);
    const second = await polygonRows(raster, part.slice(middle), statistics, signal);
    return { bands: first.bands, rows: [...first.rows, ...second.rows] };
  }
}

export interface RasterColumns {
  geojson: GeoJSON.FeatureCollection;
  columns: string[];
  featuresWithoutValue: number;
}

export async function withRasterColumns({
  geojson,
  rasters,
  statistics,
  signal,
  onProgress,
}: {
  geojson: GeoJSON.FeatureCollection;
  rasters: NamedRaster[];
  statistics: Statistic[];
  signal: AbortSignal;
  onProgress: (fraction: number) => void;
}): Promise<RasterColumns> {
  const { features } = geojson;
  const points = pointParts(pointPlaces(features));
  const polygons = polygonParts(polygonPlaces(features));
  const requests = rasters.length * (points.length + polygons.length);
  const taken = new Set(features.flatMap(({ properties }) => Object.keys(properties ?? {})));
  const added: Record<string, number | null>[] = features.map(() => ({}));
  const hasValue = features.map(() => false);
  const columns: string[] = [];
  let answered = 0;

  for (const { name, input } of rasters) {
    const prefix = columnPrefix(name);
    const columnNames = new Map<string, string>();
    const columnOf = (wanted: string) => {
      const known = columnNames.get(wanted);
      if (known) return known;
      const unused = unusedName(wanted, taken);
      columnNames.set(wanted, unused);
      columns.push(unused);
      return unused;
    };
    const addRows = (part: Place<unknown>[], suffixes: string[], { bands, rows }: RowsOfPart) => {
      const names = bands.map((band) =>
        suffixes.map((suffix) =>
          columnOf([prefix, bands.length > 1 ? `b${band}` : '', suffix].filter(Boolean).join('_')),
        ),
      );
      rows.forEach((ofBands, place) => {
        const { featureIndex } = part[place];
        ofBands?.forEach((values, band) => {
          values.forEach((value, column) => {
            added[featureIndex][names[band][column]] = value;
            const isEmptyCount = value === 0 && suffixes[column] === COLUMN_SUFFIX.count;
            if (value !== null && !isEmptyCount) hasValue[featureIndex] = true;
          });
        });
      });
      answered += 1;
      onProgress(answered / requests);
    };
    const statisticSuffixes = statistics.map((statistic) => COLUMN_SUFFIX[statistic]);
    for (const part of points) addRows(part, [''], await pointRows(input, part, signal));
    for (const part of polygons) {
      addRows(part, statisticSuffixes, await polygonRows(input, part, statistics, signal));
    }
  }

  const empty = Object.fromEntries(columns.map((column) => [column, null]));
  return {
    columns,
    featuresWithoutValue: hasValue.filter((has) => !has).length,
    geojson: {
      ...geojson,
      features: features.map((feature, index) => ({
        ...feature,
        properties: { ...feature.properties, ...empty, ...added[index] },
      })),
    },
  };
}
