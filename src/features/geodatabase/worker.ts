import { answerRequest, filesWithin } from './answerRequest';
import type { GeodatabaseRequest } from './geodatabases';
import init from './wasm/geoplumb_filegdb_wasm';

// the DOM types of typescript have no FileReaderSync, which only workers have
declare const FileReaderSync: new () => { readAsArrayBuffer(blob: Blob): ArrayBuffer };

self.onmessage = async ({ data }: MessageEvent<GeodatabaseRequest>) => {
  try {
    await init({ module_or_path: new URL('./wasm/geoplumb_filegdb_wasm_bg.wasm', import.meta.url) });
  } catch (failure) {
    self.postMessage({ problem: `The geodatabase reader did not load: ${(failure as Error).message}` });
    return;
  }
  const reader = new FileReaderSync();
  const files = filesWithin(data.files, (file) => new Uint8Array(reader.readAsArrayBuffer(file)));
  answerRequest(files, data.layer, (reply) => self.postMessage(reply));
};
