import { readFileSync } from 'node:fs';
import { vi } from 'vitest';

export const projicioWasm = async (original: () => Promise<typeof import('../../src/overlay/wasm/projicio_wasm')>) => {
  const wasm = await original();
  const bytes = readFileSync('src/overlay/wasm/projicio_wasm_bg.wasm');
  return { ...wasm, default: async () => wasm.initSync({ module: bytes }) };
};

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
