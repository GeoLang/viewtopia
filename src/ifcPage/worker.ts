import init, { openIfc } from './wasm/tiletopia_wasm';

export type ReadingStep = 'shapes' | 'properties' | 'tiles';

export type WorkerAnswer =
  | { kind: 'progress'; step: ReadingStep; fractionDone: number | undefined }
  | {
      kind: 'read';
      tileset: string;
      elements: string;
      missingGeometry: string | undefined;
      glbByUri: Map<string, Uint8Array<ArrayBuffer>>;
    }
  | { kind: 'failed'; reason: string };

function answer(message: WorkerAnswer, transfer: Transferable[] = []): void {
  self.postMessage(message, { transfer });
}

function failureReason(failure: unknown): string {
  // wasm traps carry no reason, and running out of memory is one of them
  if (failure instanceof WebAssembly.RuntimeError) {
    return 'The reader stopped part way through this file. It may need more memory than a browser tab can have.';
  }
  return failure instanceof Error ? failure.message : String(failure);
}

self.onmessage = async ({ data: file }: MessageEvent<File>) => {
  try {
    await init({ module_or_path: new URL('./wasm/tiletopia_wasm_bg.wasm', import.meta.url) });
    const source = new Uint8Array(await file.arrayBuffer());
    const model = openIfc(source, (step: ReadingStep, fractionDone: number | undefined) =>
      answer({ kind: 'progress', step, fractionDone }),
    );
    const glbByUri = new Map<string, Uint8Array<ArrayBuffer>>();
    for (const uri of model.tileUris()) {
      glbByUri.set(uri, model.takeGlb(uri) as Uint8Array<ArrayBuffer>);
    }
    answer(
      {
        kind: 'read',
        tileset: model.tileset,
        elements: model.elements,
        missingGeometry: model.missingGeometry,
        glbByUri,
      },
      [...glbByUri.values()].map((glb) => glb.buffer),
    );
  } catch (failure) {
    answer({ kind: 'failed', reason: failureReason(failure) });
  }
};
