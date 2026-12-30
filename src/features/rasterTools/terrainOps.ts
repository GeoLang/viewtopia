import * as turf from '@turf/turf';
import type { Bbox } from '../../lib/bbox';
import type { RasterOpRequest } from './rasterOps';

// tiletopia takes at most this far
export const FARTHEST_VIEW_METERS = 50_000;
const TERRAIN_CELL_METERS = 30;
const MOST_CELLS_OUT = 1000;

export interface ViewshedRequest {
  longitude: number;
  latitude: number;
  heightMeters: number;
  radiusMeters: number;
}

export function viewshedOnTerrain(request: ViewshedRequest, name: string): RasterOpRequest {
  const cellMeters = Math.max(TERRAIN_CELL_METERS, request.radiusMeters / MOST_CELLS_OUT);
  return { ...viewshedOnInput('terrain', request, name), cell_size: cellMeters };
}

export function viewshedOnInput(
  input: RasterOpRequest['input'],
  { longitude, latitude, heightMeters, radiusMeters }: ViewshedRequest,
  name: string,
): RasterOpRequest {
  const around = turf.circle([longitude, latitude], radiusMeters, { units: 'meters' });
  const [west, south, east, north] = turf.bbox(around);
  return {
    input,
    op: { kind: 'viewshed', observer: [longitude, latitude], height: heightMeters, radius: radiusMeters },
    region: [west, south, east, north],
    name,
  };
}

const LOWEST_GROUND_METERS = -12_000;

export function groundBelow(levelMeters: number, region: Bbox, name: string): RasterOpRequest {
  return {
    input: 'terrain',
    op: { kind: 'reclassify', classes: [{ min: LOWEST_GROUND_METERS, max: levelMeters, value: 1 }] },
    region,
    name,
  };
}
