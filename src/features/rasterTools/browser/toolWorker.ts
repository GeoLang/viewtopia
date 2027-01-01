import { OverBrowserLimit } from '../../surfaces/browser/browserLimits';
import { computeSurface } from '../../surfaces/browser/computeSurface';
import initSurfaces from '../../surfaces/browser/surfaces-wasm/nubis_surfaces_wasm';
import type { SurfaceRequest } from '../rasterOps';
import { computeStrip, computeTool, type ToolAnswer, type ToolJob } from './computeTool';
import type { RasterStrip } from './joinStrips';
import init from './terrano-wasm/terrano_wasm';

export type WorkerJob = { tool: ToolJob } | { strip: ToolJob } | { surface: SurfaceRequest };
export type WorkerAnswer = ToolAnswer | RasterStrip;
export type WorkerReply<Answer extends WorkerAnswer> = { answer: Answer } | { problem: string; overLimit: { finestCellSize: number | null } | null };

async function answerTo(job: WorkerJob): Promise<WorkerAnswer> {
  if ('strip' in job) return computeStrip(job.strip);
  if ('tool' in job) return computeTool(job.tool);
  await initSurfaces({
    module_or_path: new URL('../../surfaces/browser/surfaces-wasm/nubis_surfaces_wasm_bg.wasm', import.meta.url),
  });
  return computeSurface(job.surface);
}

function buffersOf(answer: WorkerAnswer): ArrayBuffer[] {
  const arrays = 'flat' in answer ? [answer.flat] : [answer.geotiff].flat();
  return arrays.map(({ buffer }) => buffer as ArrayBuffer);
}

function replyWith(reply: WorkerReply<WorkerAnswer>, transfer: Transferable[] = []): void {
  self.postMessage(reply, { transfer });
}

self.onmessage = async ({ data }: MessageEvent<WorkerJob>) => {
  try {
    await init({ module_or_path: new URL('./terrano-wasm/terrano_wasm_bg.wasm', import.meta.url) });
    const answer = await answerTo(data);
    replyWith({ answer }, buffersOf(answer));
  } catch (failure) {
    const problem = failure instanceof Error ? failure.message : String(failure);
    const overLimit = failure instanceof OverBrowserLimit ? { finestCellSize: failure.finestCellSize } : null;
    replyWith({ problem, overLimit });
  }
};
