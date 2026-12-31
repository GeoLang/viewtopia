import { apiHeaders, noticeRefusal } from '../../lib/apiAuth';
import { isUnreachableStatus, unreachableMessage } from '../../offline/backends';
import { localRaster, localValues } from '../localRasters/localRasters';
import type { LonLat } from '../rasterTools/rasterOps';

// nginx rewrites /tiles/ to tiletopia's /api/
const API = '/tiles/v1';
const NOT_FOUND = 404;

export type RasterInput = 'terrain' | { asset: string } | { localRaster: string };
export type AreaGeometry = GeoJSON.Polygon | GeoJSON.MultiPolygon;

export const STATISTIC_LABELS = {
  count: 'Cells with a value',
  mean: 'Mean',
  minimum: 'Minimum',
  maximum: 'Maximum',
  sum: 'Sum',
  standard_deviation: 'Standard deviation',
  median: 'Median',
  most_common: 'Most common value',
};

export type Statistic = keyof typeof STATISTIC_LABELS;

export interface ValuesAtPoints {
  bands: number[];
  // null for a point outside the raster, and for a band without a value there
  values: ((number | null)[] | null)[];
}

export interface StatisticsOfPolygons {
  bands: number[];
  polygons: Partial<Record<Statistic, number | null>>[][];
}

export class RasterValuesError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

function reasonForStatus(status: number): string {
  if (status === NOT_FOUND) return 'Only the owner of this raster can read its values.';
  if (isUnreachableStatus(status)) return unreachableMessage('tiletopia', status);
  return `The server answered HTTP ${status}.`;
}

async function post<T>(route: string, body: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${API}/${route}`, {
    method: 'POST',
    headers: apiHeaders(),
    body: JSON.stringify(body),
    signal,
  });
  noticeRefusal(response.status);
  if (response.ok) return response.json();
  const refusal: { error?: string } | null =
    response.status === NOT_FOUND ? null : await response.json().catch(() => null);
  throw new RasterValuesError(refusal?.error ?? reasonForStatus(response.status), response.status);
}

async function localValuesAtPoints(id: string, points: LonLat[]): Promise<ValuesAtPoints> {
  const { bandCount } = localRaster(id);
  return { bands: Array.from({ length: bandCount }, (_, index) => index + 1), values: await localValues(id, points) };
}

export function valuesAtPoints(
  raster: RasterInput,
  points: LonLat[],
  signal?: AbortSignal,
): Promise<ValuesAtPoints> {
  if (typeof raster === 'object' && 'localRaster' in raster) return localValuesAtPoints(raster.localRaster, points);
  return post('raster-values', { raster, points }, signal);
}

export function statisticsOfPolygons(
  raster: RasterInput,
  polygons: AreaGeometry[],
  statistics: Statistic[],
  signal?: AbortSignal,
): Promise<StatisticsOfPolygons> {
  return post('raster-statistics', { raster, polygons, statistics }, signal);
}
