import { readFileSync } from 'node:fs';
import { vi } from 'vitest';
import type { GeodatabaseRequest } from '../../src/features/geodatabase/geodatabases';
import { answerRequest, filesWithin } from '../../src/features/geodatabase/answerRequest';
import { initSync } from '../../src/features/geodatabase/wasm/geoplumb_filegdb_wasm';

export const geodatabaseZip = (name: string) => readFileSync(`tests/fixtures/geodatabase/${name}.gdb.zip`);

export function stubGeodatabaseWorker(): void {
  initSync({ module: readFileSync('src/features/geodatabase/wasm/geoplumb_filegdb_wasm_bg.wasm') });
  vi.stubGlobal(
    'Worker',
    class {
      onmessage: (event: { data: unknown }) => void = () => {};
      async postMessage(request: GeodatabaseRequest) {
        const contents = new Map<File, Uint8Array>();
        for (const file of request.files.values()) contents.set(file, new Uint8Array(await file.arrayBuffer()));
        const files = filesWithin(request.files, (file) => contents.get(file) as Uint8Array);
        answerRequest(files, request.layer, (data) => this.onmessage({ data }));
      }
      terminate() {}
    },
  );
}
