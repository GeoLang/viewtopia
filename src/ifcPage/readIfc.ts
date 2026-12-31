import { IfcElements } from './ifcElements';
import { SolidCuts } from './solidCuts';
import type { FilePlace } from './wasm/tiletopia_wasm';
import type { PropertyEdit, ReadAnswer, ReadingStep, WorkerAnswer, WorkerRequest } from './worker';

export interface ReadIfc {
  tilesetUrl: string;
  elements: IfcElements;
  solidCuts: SolidCuts;
  center: number[];
  place: FilePlace | undefined;
  missingGeometry: string | null;
  release: () => void;
}

export interface ReadingProgress {
  step: ReadingStep;
  fractionDone: number | null;
}

interface TileJson {
  content?: { uri: string };
  children?: TileJson[];
}

function pointContentAt(tile: TileJson, urlByUri: ReadonlyMap<string, string>): void {
  if (tile.content) {
    const url = urlByUri.get(tile.content.uri);
    if (!url) throw new Error(`The tileset has no content for ${tile.content.uri}.`);
    tile.content.uri = url;
  }
  for (const child of tile.children ?? []) pointContentAt(child, urlByUri);
}

export function readIfcFrom(answer: ReadAnswer): ReadIfc {
  const urlByUri = new Map<string, string>();
  for (const [uri, glb] of answer.glbByUri) {
    urlByUri.set(uri, URL.createObjectURL(new Blob([glb], { type: 'model/gltf-binary' })));
  }
  const tileset: { asset: { tilesetVersion?: string }; root: TileJson } = JSON.parse(answer.tileset);
  // cesium adds tilesetVersion to content urls as a query, and blob urls with a query fail to load
  delete tileset.asset.tilesetVersion;
  pointContentAt(tileset.root, urlByUri);
  const tilesetUrl = URL.createObjectURL(new Blob([JSON.stringify(tileset)], { type: 'application/json' }));
  const solidCuts = new SolidCuts(answer.solids);
  return {
    tilesetUrl,
    solidCuts,
    center: answer.center,
    place: answer.place,
    elements: new IfcElements(JSON.parse(answer.elements)),
    missingGeometry: answer.missingGeometry ?? null,
    release: () => {
      solidCuts.release();
      for (const url of [tilesetUrl, ...urlByUri.values()]) URL.revokeObjectURL(url);
    },
  };
}

function askWorker(
  request: WorkerRequest,
  { signal, onProgress }: { signal?: AbortSignal; onProgress?: (progress: ReadingProgress) => void },
): Promise<Exclude<WorkerAnswer, { kind: 'progress' | 'failed' }>> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    const stop = () => {
      worker.terminate();
      reject(signal?.reason);
    };
    signal?.addEventListener('abort', stop, { once: true });
    const finish = () => {
      signal?.removeEventListener('abort', stop);
      worker.terminate();
    };
    worker.onerror = (event) => {
      finish();
      reject(new Error(event.message || 'The reader could not be started.'));
    };
    worker.onmessage = ({ data }: MessageEvent<WorkerAnswer>) => {
      if (data.kind === 'progress') {
        onProgress?.({ step: data.step, fractionDone: data.fractionDone ?? null });
        return;
      }
      finish();
      if (data.kind === 'failed') reject(new Error(data.reason));
      else resolve(data);
    };
    worker.postMessage(request);
  });
}

export async function readIfc(
  file: File,
  {
    centerOfOtherModel,
    ...options
  }: { signal: AbortSignal; onProgress: (progress: ReadingProgress) => void; centerOfOtherModel?: number[] },
): Promise<ReadAnswer> {
  const answer = await askWorker({ kind: 'read', file, centerOfOtherModel }, options);
  if (answer.kind !== 'read') throw new Error(`The reader answered ${answer.kind} to a read.`);
  return answer;
}

export async function editIfc(file: File, edits: PropertyEdit[]): Promise<File> {
  const answer = await askWorker({ kind: 'edit', file, edits }, {});
  if (answer.kind !== 'edited') throw new Error(`The reader answered ${answer.kind} to an edit.`);
  return answer.file;
}
