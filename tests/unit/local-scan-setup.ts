import { vi } from 'vitest';
import { lasFile } from '../lasFile';

class ReadableBlob extends Blob {
  constructor(readonly bytes: Uint8Array<ArrayBuffer>) {
    super([bytes]);
  }
}

class ScanFile extends File {
  constructor(private readonly bytes: Uint8Array<ArrayBuffer>, name: string) {
    super([bytes], name);
  }
  override slice(from?: number, to?: number): Blob {
    return new ReadableBlob(this.bytes.slice(from, to));
  }
}

export const scanFixture = (name: string, options: Parameters<typeof lasFile>[0] = {}): File =>
  new ScanFile(new Uint8Array(lasFile(options)), name);

export class WorkerInThisThread {
  static started: WorkerInThisThread[] = [];
  onmessage: (event: { data: unknown }) => void = () => {};
  isTerminated = false;

  constructor() {
    WorkerInThisThread.started.push(this);
  }
  async postMessage(data: unknown): Promise<void> {
    await import('../../src/scanPage/worker');
    vi.stubGlobal('postMessage', (answer: unknown) => {
      if (!this.isTerminated) this.onmessage({ data: answer });
    });
    self.onmessage?.({ data } as MessageEvent);
  }
  terminate(): void {
    this.isTerminated = true;
  }
}

export function stubScanWorker(): void {
  vi.stubGlobal('Worker', WorkerInThisThread);
  vi.stubGlobal(
    'FileReaderSync',
    class {
      readAsArrayBuffer = ({ bytes }: ReadableBlob) => bytes.buffer;
    },
  );
}
