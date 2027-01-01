import { HAS_SERVER } from '../../../lib/deployment';
import { MOST_CELLS } from '../../rasterTools/browser/computeTool';
import type { SurfaceMethod } from '../../rasterTools/rasterOps';

export class OverBrowserLimit extends Error {
  constructor(
    message: string,
    readonly finestCellSize: number | null,
  ) {
    super(message);
  }
}

interface MethodLimits {
  fewestPoints: number;
  mostPoints: number;
  mostPointsOnServer: number;
  // chromium on one processor of a DGX Spark takes these seconds
  seconds: (points: number) => { once: number; perCell: number };
  isOneWorker?: true;
}

const LIMITS: Record<SurfaceMethod, MethodLimits> = {
  kriging: {
    fewestPoints: 10,
    mostPoints: 2000,
    mostPointsOnServer: 2000,
    seconds: (points) => ({ once: 1.9e-10 * points ** 3, perCell: 4.4e-8 * points }),
  },
  kriging_variance: {
    fewestPoints: 10,
    mostPoints: 1500,
    mostPointsOnServer: 2000,
    seconds: (points) => ({ once: 1.9e-10 * points ** 3, perCell: 4.5e-8 * points + 5.8e-11 * points ** 2 }),
  },
  inverse_distance: {
    fewestPoints: 3,
    mostPoints: 10_000,
    mostPointsOnServer: 10_000,
    seconds: (points) => ({ once: 2.2e-8 * points ** 2, perCell: 4.5e-9 * points }),
  },
  spline: {
    fewestPoints: 3,
    mostPoints: 10_000,
    mostPointsOnServer: 10_000,
    seconds: (points) => ({ once: 2 + 3e-4 * points, perCell: 6.8e-6 }),
    isOneWorker: true,
  },
};
const LONGEST_SECONDS = 60;

const written = (count: number) => count.toLocaleString('en');

export function limitsText(method: SurfaceMethod): string {
  const { fewestPoints, mostPoints, mostPointsOnServer } = LIMITS[method];
  const onServer = HAS_SERVER && mostPointsOnServer > mostPoints ? `, or up to ${written(mostPointsOnServer)} on the server` : '';
  return `For ${fewestPoints} to ${written(mostPoints)} points${onServer}.`;
}

export function checkPointCount(method: SurfaceMethod, count: number): void {
  const { mostPoints } = LIMITS[method];
  if (count <= mostPoints) return;
  throw new OverBrowserLimit(
    `The layer has ${written(count)} points, and the browser computes this method from up to ${written(mostPoints)}.`,
    null,
  );
}

export const partCount = (method: SurfaceMethod, workers: number): number => (LIMITS[method].isOneWorker ? 1 : workers);

export function mostCells(method: SurfaceMethod, count: number, parts: number): number {
  const { once, perCell } = LIMITS[method].seconds(count);
  return Math.min(MOST_CELLS, ((LONGEST_SECONDS - once) / perCell) * parts);
}
