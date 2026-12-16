import type { CutPlane } from '../features/scene/sectionCut';
import init, { ModelSolids } from './wasm/tiletopia_wasm';
import type { PackedSolids } from './worker';

export type SolidsRequest = { kind: 'load'; solids: PackedSolids } | { kind: 'cut'; id: number; cut: CutPlane };

export type SolidsAnswer = { id: number; section: string } | { id: number; failure: string };

let loading: Promise<ModelSolids> | null = null;

async function load({ sizes, positions, indices }: PackedSolids): Promise<ModelSolids> {
  await init({ module_or_path: new URL('./wasm/tiletopia_wasm_bg.wasm', import.meta.url) });
  return new ModelSolids(sizes, positions, indices);
}

async function cutThrough(cut: CutPlane): Promise<string> {
  if (!loading) throw new Error('No solids were loaded.');
  const solids = await loading;
  if ('axis' in cut) return solids.cutAcrossAxis(cut.axis, cut.position);
  return solids.cutOnPlane(Float64Array.from(cut.normal), cut.offset);
}

self.onmessage = async ({ data: request }: MessageEvent<SolidsRequest>) => {
  if (request.kind === 'load') {
    loading = load(request.solids);
    return;
  }
  const { id, cut } = request;
  let answer: SolidsAnswer;
  try {
    answer = { id, section: await cutThrough(cut) };
  } catch (failure) {
    answer = { id, failure: failure instanceof Error ? failure.message : String(failure) };
  }
  self.postMessage(answer);
};
