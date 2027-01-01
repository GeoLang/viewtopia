import { isPhone } from '../../../lib/isPhone';
import { OverBrowserLimit, partCount } from '../../surfaces/browser/browserLimits';
import type { SurfaceChecks, SurfacePart } from '../../surfaces/browser/computeSurface';
import type { SurfaceRequest } from '../rasterOps';
import { canBeComputedInStrips, type ToolAnswer, type ToolJob, type ToolRaster } from './computeTool';
import { joinStrips, type RasterStrip } from './joinStrips';
import type { WorkerAnswer, WorkerJob, WorkerReply } from './toolWorker';

// terrano's writeGeotiff writes tiles of this height
const TILE_ROWS = 512;

export function stripsOf(job: ToolJob, mostStrips: number): ToolJob[] {
  const { window, chunkHeight, cellSize, origin } = job;
  const tileRows = Math.ceil(window.height / TILE_ROWS);
  const count = canBeComputedInStrips(job.kind) ? Math.min(mostStrips, tileRows, Math.ceil(window.height / chunkHeight)) : 1;
  if (count < 2) return [job];
  return Array.from({ length: count }, (_, strip) => {
    const first = Math.floor((strip * tileRows) / count) * TILE_ROWS;
    const end = Math.min(window.height, Math.floor(((strip + 1) * tileRows) / count) * TILE_ROWS);
    return {
      ...job,
      window: { ...window, top: window.top + first, height: end - first },
      origin: [origin[0], origin[1] - first * cellSize],
      squareMetres: job.squareMetres.slice(first, end),
      points: job.points.map((place, at) => (at % 2 === 0 ? place : place - first)),
    };
  });
}

// chromium takes 50 MB more for each worker, and phones close a page that takes too much
const MOST_WORKERS = isPhone ? 2 : 8;

function buffersOf(job: WorkerJob): ArrayBuffer[] {
  return 'joinedSurface' in job ? job.joinedSurface.parts.map(({ cells }) => cells.buffer) : [];
}

let running: { stop: () => void } | null = null;

// null when the run is cancelled
async function answersOf<Answer extends WorkerAnswer>(jobs: WorkerJob[]): Promise<Answer[] | null> {
  // wasm modules never give memory back, so each run has new workers
  const workers = jobs.map(() => new Worker(new URL('./toolWorker.ts', import.meta.url), { type: 'module' }));
  const answers = workers.map(
    (worker, index) =>
      new Promise<Answer>((resolve, reject) => {
        worker.onmessage = ({ data }: MessageEvent<WorkerReply<Answer>>) => {
          if ('answer' in data) resolve(data.answer);
          else reject(data.overLimit ? new OverBrowserLimit(data.problem, data.overLimit.finestCellSize) : new Error(data.problem));
        };
        worker.onerror = ({ message }) => reject(new Error(message || 'The browser stopped the tool. It may be out of memory.'));
        worker.postMessage(jobs[index], buffersOf(jobs[index]));
      }),
  );
  const cancelled = new Promise<null>((resolve) => {
    running = { stop: () => resolve(null) };
  });
  return Promise.race([Promise.all(answers), cancelled]).finally(() => {
    for (const worker of workers) worker.terminate();
  });
}

const workersOfARun = () => Math.max(1, Math.min(MOST_WORKERS, navigator.hardwareConcurrency - 1));

export async function computedTool(job: ToolJob): Promise<ToolAnswer | null> {
  const strips = stripsOf(job, workersOfARun());
  if (strips.length > 1) {
    const answers = await answersOf<RasterStrip>(strips.map((strip) => ({ strip })));
    return answers && joinStrips(answers);
  }
  const answers = await answersOf<ToolAnswer>([{ tool: job }]);
  return answers && answers[0];
}

export async function computedSurface(request: SurfaceRequest): Promise<ToolRaster | null> {
  const count = partCount(request.method, workersOfARun());
  const parts = Array.from({ length: count }, (_, part) => ({ surfacePart: { request, part, count } }));
  const answers = await answersOf<SurfacePart | SurfaceChecks>([...parts, { surfaceChecks: { request, count } }]);
  if (!answers) return null;
  const surface = {
    parts: answers.filter((answer) => 'cells' in answer),
    checks: answers.filter((answer) => 'checks' in answer)[0],
  };
  const rasters = await answersOf<ToolRaster>([{ joinedSurface: surface }]);
  return rasters && rasters[0];
}

export function cancelBrowserRun(): void {
  running?.stop();
}
