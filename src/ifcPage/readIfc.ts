import type { ReadingStep, WorkerAnswer } from './worker';

export interface IfcElement {
  id: string;
  class: string;
  name: string | null;
  storey: string | null;
  properties: { key: string; value: string }[];
}

export interface ReadIfc {
  tilesetUrl: string;
  elements: Map<string, IfcElement>;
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

export function readIfcFrom(answer: Extract<WorkerAnswer, { kind: 'read' }>): ReadIfc {
  const urlByUri = new Map<string, string>();
  for (const [uri, glb] of answer.glbByUri) {
    urlByUri.set(uri, URL.createObjectURL(new Blob([glb], { type: 'model/gltf-binary' })));
  }
  const tileset: { asset: { tilesetVersion?: string }; root: TileJson } = JSON.parse(answer.tileset);
  // cesium adds tilesetVersion to content urls as a query, and blob urls with a query fail to load
  delete tileset.asset.tilesetVersion;
  pointContentAt(tileset.root, urlByUri);
  const tilesetUrl = URL.createObjectURL(new Blob([JSON.stringify(tileset)], { type: 'application/json' }));
  const elements: IfcElement[] = JSON.parse(answer.elements);
  return {
    tilesetUrl,
    elements: new Map(elements.map((element) => [element.id, element])),
    missingGeometry: answer.missingGeometry ?? null,
    release: () => {
      for (const url of [tilesetUrl, ...urlByUri.values()]) URL.revokeObjectURL(url);
    },
  };
}

export function readIfc(
  file: File,
  { signal, onProgress }: { signal: AbortSignal; onProgress: (progress: ReadingProgress) => void },
): Promise<ReadIfc> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    const stop = () => {
      worker.terminate();
      reject(signal.reason);
    };
    signal.addEventListener('abort', stop, { once: true });
    const finish = () => {
      signal.removeEventListener('abort', stop);
      worker.terminate();
    };
    worker.onerror = (event) => {
      finish();
      reject(new Error(event.message || 'The reader could not be started.'));
    };
    worker.onmessage = ({ data }: MessageEvent<WorkerAnswer>) => {
      if (data.kind === 'progress') {
        onProgress({ step: data.step, fractionDone: data.fractionDone ?? null });
        return;
      }
      finish();
      if (data.kind === 'failed') reject(new Error(data.reason));
      else resolve(readIfcFrom(data));
    };
    worker.postMessage(file);
  });
}
