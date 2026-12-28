import { collectPoints, numericProperties, pointsWithNumber } from '../../lib/pointData';
import { startSurface, type SurfaceMethod, type SurfaceRequest } from '../rasterTools/rasterOps';
import { followRun, useRasterOpRunStore, type RasterOpRun } from '../rasterTools/runStore';

// tiletopia refuses longer names
export const LONGEST_NAME = 200;

export const SURFACE_METHODS: Record<SurfaceMethod, { title: string; description: string }> = {
  kriging: {
    title: 'Kriging',
    description: 'Weighs the points by how much values differ over distance. For 10 to 2,000 points.',
  },
  kriging_variance: {
    title: 'Kriging variance',
    description:
      'How uncertain kriging is at each cell, in the square of the unit of the column. Low near points, high away from them.',
  },
  inverse_distance: {
    title: 'Inverse distance',
    description: 'The mean of all points, where near points count most. For 3 to 10,000 points.',
  },
  spline: {
    title: 'Smooth spline',
    description:
      'A smooth surface that passes close to the points. Between them it can go below the lowest value or above the highest, so a concentration can come out negative. For 3 to 10,000 points.',
  },
};

export function numberColumns(geojson: GeoJSON.FeatureCollection): string[] {
  return numericProperties(collectPoints(geojson));
}

export interface ColumnPoints {
  points: SurfaceRequest['points'];
  withoutNumberCount: number;
}

export function columnPoints(geojson: GeoJSON.FeatureCollection, column: string): ColumnPoints {
  const records = collectPoints(geojson);
  const withNumber = pointsWithNumber(records, column);
  return {
    points: withNumber.map(({ position, properties }) => [...position, Number(properties[column])]),
    withoutNumberCount: records.length - withNumber.length,
  };
}

export function withoutNumberText({ points, withoutNumberCount }: ColumnPoints): string | null {
  if (withoutNumberCount === 0) return null;
  const total = points.length + withoutNumberCount;
  return `${withoutNumberCount} of ${total} points have no number in this column and are left out. A text like "<0.5" is not a number.`;
}

export function suggestedName(method: SurfaceMethod, column: string, layerName: string): string {
  return `${SURFACE_METHODS[method].title} of ${column}, ${layerName}`.slice(0, LONGEST_NAME);
}

export async function runSurface(request: SurfaceRequest): Promise<RasterOpRun | null> {
  await followRun(() => startSurface(request));
  return useRasterOpRunStore.getState().run;
}
