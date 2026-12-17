import type { ScanAnswers, ScanMessage, ScanRequest, TileJson, TilesetJson } from './worker';

export class OutOfMemory extends Error {}

export interface ReadingWatcher {
  onProgress: (fractionRead: number) => void;
  onPreview: (tilesetUrl: string) => void;
}

interface Waiting {
  resolve: (answer: ScanAnswers[keyof ScanAnswers]) => void;
  reject: (reason: Error) => void;
}

export interface DrawnTileset {
  url: string;
  release: () => void;
}

function pointContentAt(tile: TileJson, urlByName: ReadonlyMap<string, string>): void {
  if (tile.content) {
    const url = urlByName.get(tile.content.uri);
    if (!url) throw new Error(`The tileset has no content for ${tile.content.uri}.`);
    tile.content.uri = url;
  }
  for (const child of tile.children ?? []) pointContentAt(child, urlByName);
}

export function drawnTileset(tileset: TilesetJson, contentByName: ReadonlyMap<string, Blob>): DrawnTileset {
  const urlByName = new Map([...contentByName].map(([name, content]) => [name, URL.createObjectURL(content)]));
  const withUrls = structuredClone(tileset);
  // cesium adds tilesetVersion to content urls as a query, and blob urls with a query fail to load
  delete withUrls.asset.tilesetVersion;
  pointContentAt(withUrls.root, urlByName);
  const url = URL.createObjectURL(new Blob([JSON.stringify(withUrls)], { type: 'application/json' }));
  return {
    url,
    release: () => {
      for (const created of [url, ...urlByName.values()]) URL.revokeObjectURL(created);
    },
  };
}

export class ScanReader {
  private readonly worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  private readonly waitingById = new Map<number, Waiting>();
  private readonly previews: DrawnTileset[] = [];
  private lastId = 0;

  constructor(watcher: ReadingWatcher) {
    this.worker.onerror = (event) => this.stop(new Error(event.message || 'The reader could not be started.'));
    this.worker.onmessage = ({ data }: MessageEvent<ScanMessage>) => {
      if (data.kind === 'progress') {
        watcher.onProgress(data.fractionRead);
        return;
      }
      if (data.kind === 'preview') {
        const name = data.tileset.root.content?.uri;
        if (!name) throw new Error('A preview has no content.');
        const preview = drawnTileset(data.tileset, new Map([[name, data.content]]));
        this.previews.push(preview);
        watcher.onPreview(preview.url);
        return;
      }
      const waiting = this.waitingById.get(data.id);
      this.waitingById.delete(data.id);
      if (data.kind === 'answer') waiting?.resolve(data.answer);
      else waiting?.reject(data.outOfMemory ? new OutOfMemory(data.reason) : new Error(data.reason));
    };
  }

  ask<Request extends ScanRequest>(request: Request): Promise<ScanAnswers[Request['kind']]> {
    const id = ++this.lastId;
    return new Promise((resolve, reject) => {
      this.waitingById.set(id, { resolve: resolve as Waiting['resolve'], reject });
      this.worker.postMessage({ id, request });
    });
  }

  releasePreviews(): void {
    for (const preview of this.previews.splice(0)) preview.release();
  }

  stop(reason: Error): void {
    this.worker.terminate();
    this.releasePreviews();
    for (const { reject } of this.waitingById.values()) reject(reason);
    this.waitingById.clear();
  }
}
