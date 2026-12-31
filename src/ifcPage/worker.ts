import init, { addProperty, changeProperty, openIfc, type FilePlace } from './wasm/tiletopia_wasm';
import { splitPropertyKey } from './propertySets';

export type ReadingStep = 'shapes' | 'properties' | 'tiles';

export interface PropertyEdit {
  kind: 'change' | 'add';
  expressIds: number[];
  key: string;
  value: string | number | boolean;
}

export type WorkerRequest =
  | { kind: 'read'; file: File; centerOfOtherModel: number[] | undefined }
  | { kind: 'edit'; file: File; edits: PropertyEdit[] };

export interface PackedSolids {
  sizes: string;
  positions: Float32Array<ArrayBuffer>;
  indices: Uint32Array<ArrayBuffer>;
}

export interface ReadAnswer {
  kind: 'read';
  tileset: string;
  elements: string;
  missingGeometry: string | undefined;
  center: number[];
  place: FilePlace | undefined;
  solids: PackedSolids;
  glbByUri: Map<string, Uint8Array<ArrayBuffer>>;
}

export type WorkerAnswer =
  | { kind: 'progress'; step: ReadingStep; fractionDone: number | undefined }
  | ReadAnswer
  | { kind: 'edited'; file: File }
  | { kind: 'failed'; reason: string };

function answer(message: WorkerAnswer, transfer: Transferable[] = []): void {
  self.postMessage(message, { transfer });
}

function failureReason(failure: unknown): string {
  // rust aborts on an allocation the browser refuses, which reaches javascript as a WebAssembly.RuntimeError
  if (failure instanceof WebAssembly.RuntimeError) {
    return `The reader stopped: ${failure.message}. The model may need more memory than a browser tab has.`;
  }
  return failure instanceof Error ? failure.message : String(failure);
}

function read(source: Uint8Array, centerOfOtherModel: number[] | undefined): void {
  const model = openIfc(
    source,
    (step: ReadingStep, fractionDone: number | undefined) => answer({ kind: 'progress', step, fractionDone }),
    centerOfOtherModel && Float64Array.from(centerOfOtherModel),
  );
  const glbByUri = new Map<string, Uint8Array<ArrayBuffer>>();
  for (const uri of model.tileUris()) {
    glbByUri.set(uri, model.takeGlb(uri) as Uint8Array<ArrayBuffer>);
  }
  const solids = {
    sizes: model.solidSizes,
    positions: model.takeSolidPositions() as Float32Array<ArrayBuffer>,
    indices: model.takeSolidIndices() as Uint32Array<ArrayBuffer>,
  };
  answer(
    {
      kind: 'read',
      tileset: model.tileset,
      elements: model.elements,
      missingGeometry: model.missingGeometry,
      center: [...model.center],
      place: model.place,
      solids,
      glbByUri,
    },
    [solids.positions.buffer, solids.indices.buffer, ...[...glbByUri.values()].map((glb) => glb.buffer)],
  );
}

function edited(source: Uint8Array, { kind, expressIds, key, value }: PropertyEdit): Uint8Array {
  if (kind === 'change') return changeProperty(source, expressIds[0], key, value);
  const property = splitPropertyKey(key);
  if (!property) throw new Error(`${key} is not a set name, a dot and a property name.`);
  return addProperty(source, Uint32Array.from(expressIds), property.setName, property.name, value);
}

self.onmessage = async ({ data: request }: MessageEvent<WorkerRequest>) => {
  try {
    await init({ module_or_path: new URL('./wasm/tiletopia_wasm_bg.wasm', import.meta.url) });
    const source = new Uint8Array(await request.file.arrayBuffer());
    if (request.kind === 'read') {
      read(source, request.centerOfOtherModel);
      return;
    }
    const bytes = request.edits.reduce(edited, source) as Uint8Array<ArrayBuffer>;
    answer({ kind: 'edited', file: new File([bytes], request.file.name) });
  } catch (failure) {
    answer({ kind: 'failed', reason: failureReason(failure) });
  }
};
