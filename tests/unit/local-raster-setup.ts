import { readFileSync } from 'node:fs';
import { vi } from 'vitest';

type WasmModule = { initSync: (module: { module: Uint8Array }) => unknown };

export const wasmOfFile = async <Module extends WasmModule>(original: () => Promise<Module>, path: string) => {
  const wasm = await original();
  return { ...wasm, default: async () => wasm.initSync({ module: readFileSync(path) }) };
};

export const projicioWasm = (original: () => Promise<typeof import('../../src/overlay/wasm/projicio_wasm')>) =>
  wasmOfFile(original, 'src/overlay/wasm/projicio_wasm_bg.wasm');

export const workerInThisThread = async () => {
  const { rasterOperations } = await import('../../src/features/localRasters/rasterOperations');
  return { createWorkerCall: () => (op: string, args: never[]) => rasterOperations[op](...args) };
};

export function stubFileReader(): void {
  // geotiff reads blobs with it, and node has none
  vi.stubGlobal(
    'FileReader',
    class {
      result: ArrayBuffer | null = null;
      onload: (event: object) => void = () => {};
      async readAsArrayBuffer(blob: Blob) {
        this.result = await blob.arrayBuffer();
        this.onload({ target: this });
      }
    },
  );
}

export const namedFile = (name: string, contents: BlobPart) => ({ path: name, file: new File([contents], name) });
export const rasterFixture = (name: string) => namedFile(name, readFileSync(`tests/fixtures/raster/${name}`));
