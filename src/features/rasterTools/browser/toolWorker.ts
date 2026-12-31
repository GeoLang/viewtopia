import { computeTool, type ToolJob } from './computeTool';
import init from './terrano-wasm/terrano_wasm';

self.onmessage = async ({ data }: MessageEvent<ToolJob>) => {
  try {
    await init({ module_or_path: new URL('./terrano-wasm/terrano_wasm_bg.wasm', import.meta.url) });
    const answer = await computeTool(data);
    const { buffer } = answer.kind === 'raster' ? answer.bytes : answer.flat;
    self.postMessage({ answer }, { transfer: [buffer as ArrayBuffer] });
  } catch (failure) {
    self.postMessage({ problem: failure instanceof Error ? failure.message : String(failure) });
  }
};
