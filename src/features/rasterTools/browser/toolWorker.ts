import { OverBrowserLimit } from '../../surfaces/browser/browserLimits';
import { computeSurface } from '../../surfaces/browser/computeSurface';
import initSurfaces from '../../surfaces/browser/surfaces-wasm/nubis_surfaces_wasm';
import type { SurfaceRequest } from '../rasterOps';
import { computeTool, type ToolAnswer, type ToolJob } from './computeTool';
import init from './terrano-wasm/terrano_wasm';

export type WorkerJob = { tool: ToolJob } | { surface: SurfaceRequest };
export type WorkerReply = { answer: ToolAnswer } | { problem: string; overLimit: { finestCellSize: number | null } | null };

async function answerTo(job: WorkerJob): Promise<ToolAnswer> {
  if ('tool' in job) return computeTool(job.tool);
  await initSurfaces({
    module_or_path: new URL('../../surfaces/browser/surfaces-wasm/nubis_surfaces_wasm_bg.wasm', import.meta.url),
  });
  return computeSurface(job.surface);
}

function replyWith(reply: WorkerReply, transfer: Transferable[] = []): void {
  self.postMessage(reply, { transfer });
}

self.onmessage = async ({ data }: MessageEvent<WorkerJob>) => {
  try {
    await init({ module_or_path: new URL('./terrano-wasm/terrano_wasm_bg.wasm', import.meta.url) });
    const answer = await answerTo(data);
    const { buffer } = answer.kind === 'raster' ? answer.bytes : answer.flat;
    replyWith({ answer }, [buffer as ArrayBuffer]);
  } catch (failure) {
    const problem = failure instanceof Error ? failure.message : String(failure);
    const overLimit = failure instanceof OverBrowserLimit ? { finestCellSize: failure.finestCellSize } : null;
    replyWith({ problem, overLimit });
  }
};
