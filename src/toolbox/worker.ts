/**
 * Toolbox compute worker: initializes the topoi wasm module once, then serves
 * engine.ts requests. Collections are structured-cloned in and out, which is
 * what keeps a whole-layer buffer off the UI thread.
 */
import { featureDistances } from './distances';
import { areasToLines, collect, explode } from './multipart';
import { layerStatistics } from './statistics';
import initStatistics from './statistics-wasm/nubis_statistics_wasm';
import {
  loadTopoi,
  topoiBuffer,
  topoiCentroid,
  topoiClipRect,
  topoiConcaveHull,
  topoiConvexHull,
  topoiCutAreas,
  topoiDissolve,
  topoiGrid,
  topoiLinesToAreas,
  topoiMakeValid,
  topoiOverlay,
  topoiPairOverlaps,
  topoiParallelLines,
  topoiPointsAlongLines,
  topoiRepairAreas,
  topoiRepairLines,
  topoiSimplify,
  topoiSkeleton,
  topoiSpatialJoin,
  topoiSplitLines,
  topoiSquareBuffer,
  topoiTriangulation,
  topoiValidate,
  topoiVoronoi,
} from './topoi';

export type WorkerRequest = { id: number; op: string; args: never[] };

const ops: Record<string, (...args: never[]) => unknown> = {
  buffer: topoiBuffer,
  'square-buffer': topoiSquareBuffer,
  simplify: topoiSimplify,
  centroid: topoiCentroid,
  'convex-hull': topoiConvexHull,
  'concave-hull': topoiConcaveHull,
  'points-along-lines': topoiPointsAlongLines,
  'split-lines': topoiSplitLines,
  'parallel-lines': topoiParallelLines,
  'lines-to-areas': topoiLinesToAreas,
  'areas-to-lines': areasToLines,
  skeleton: topoiSkeleton,
  dissolve: topoiDissolve,
  overlay: topoiOverlay,
  'pair-overlaps': topoiPairOverlaps,
  'clip-rect': topoiClipRect,
  'cut-areas': topoiCutAreas,
  voronoi: topoiVoronoi,
  triangulation: topoiTriangulation,
  grid: topoiGrid,
  'spatial-join': topoiSpatialJoin,
  validate: topoiValidate,
  'make-valid': topoiMakeValid,
  'repair-lines': topoiRepairLines,
  'repair-areas': topoiRepairAreas,
  distances: featureDistances,
  explode,
  collect,
  statistics: layerStatistics,
};

let statisticsReady: Promise<unknown> | null = null;

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const { id, op, args } = e.data;
  try {
    await loadTopoi();
    if (op === 'statistics') {
      statisticsReady ??= initStatistics({
        module_or_path: new URL('./statistics-wasm/nubis_statistics_wasm_bg.wasm', import.meta.url),
      });
      await statisticsReady;
    }
    const run = ops[op];
    if (!run) throw new Error(`unknown toolbox op ${op}`);
    self.postMessage({ id, ok: true, result: run(...args) });
  } catch (err) {
    self.postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
