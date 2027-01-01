import { isPhone } from '../../../lib/isPhone';
import { OverBrowserLimit } from '../../surfaces/browser/browserLimits';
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
    };
  });
}

// chromium takes 50 MB more for each worker, and phones close a page that takes too much
const MOST_WORKERS = isPhone ? 2 : 8;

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
        worker.postMessage(jobs[index]);
      }),
  );
  const cancelled = new Promise<null>((resolve) => {
    running = { stop: () => resolve(null) };
  });
  return Promise.race([Promise.all(answers), cancelled]).finally(() => {
    for (const worker of workers) worker.terminate();
  });
}

export async function computed(job: { surface: SurfaceRequest }): Promise<ToolRaster | null>;
export async function computed(job: { tool: ToolJob }): Promise<ToolAnswer | null>;
export async function computed(job: { surface: SurfaceRequest } | { tool: ToolJob }): Promise<ToolAnswer | null> {
  const strips = 'tool' in job ? stripsOf(job.tool, Math.min(MOST_WORKERS, navigator.hardwareConcurrency - 1)) : [];
  if (strips.length > 1) {
    const answers = await answersOf<RasterStrip>(strips.map((strip) => ({ strip })));
    return answers && joinStrips(answers);
  }
  const answers = await answersOf<ToolAnswer>([job]);
  return answers && answers[0];
}

export function cancelBrowserRun(): void {
  running?.stop();
}
