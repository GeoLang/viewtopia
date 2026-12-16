import type { CutPlane, SectionCut } from '../features/scene/sectionCut';
import type { SolidsAnswer, SolidsRequest } from './solidsWorker';
import type { PackedSolids } from './worker';

interface Waiting {
  resolve: (cut: SectionCut) => void;
  reject: (reason: Error) => void;
}

export class SolidCuts {
  private worker: Worker | null = null;
  private lastId = 0;
  private readonly waiting = new Map<number, Waiting>();

  constructor(private readonly solids: PackedSolids) {}

  private startedWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(new URL('./solidsWorker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<SolidsAnswer>) => {
      const waiting = this.waiting.get(data.id);
      this.waiting.delete(data.id);
      if ('failure' in data) waiting?.reject(new Error(data.failure));
      else waiting?.resolve(JSON.parse(data.section));
    };
    worker.onerror = (event) => {
      for (const { reject } of this.waiting.values()) reject(new Error(event.message));
      this.waiting.clear();
    };
    const request: SolidsRequest = { kind: 'load', solids: this.solids };
    worker.postMessage(request, [this.solids.positions.buffer, this.solids.indices.buffer]);
    this.worker = worker;
    return worker;
  }

  readonly readSectionCut = (cut: CutPlane, signal: AbortSignal): Promise<SectionCut> =>
    new Promise((resolve, reject) => {
      this.lastId += 1;
      const id = this.lastId;
      this.waiting.set(id, { resolve, reject });
      signal.addEventListener('abort', () => {
        this.waiting.delete(id);
        reject(signal.reason);
      });
      const request: SolidsRequest = { kind: 'cut', id, cut };
      this.startedWorker().postMessage(request);
    });

  release(): void {
    this.worker?.terminate();
  }
}
