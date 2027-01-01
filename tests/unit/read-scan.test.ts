import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { readScan } from '../../src/scanPage/readScan';

const MILLION = 1_000_000;
const limits: number[] = [];
let workersRunning = 0;
let mostPointsInMemory: number;

class WorkerWithLittleMemory {
  onmessage: (event: { data: object }) => void = () => {};
  constructor() {
    workersRunning += 1;
  }
  postMessage({ id, request }: { id: number; request: { mostPoints: number } }): void {
    limits.push(request.mostPoints);
    const data =
      request.mostPoints > mostPointsInMemory
        ? { kind: 'failed', id, reason: 'out of memory', outOfMemory: true }
        : { kind: 'answer', id, answer: { pointCount: request.mostPoints } };
    queueMicrotask(() => this.onmessage({ data }));
  }
  terminate(): void {
    workersRunning -= 1;
  }
}

beforeEach(() => {
  limits.length = 0;
  workersRunning = 0;
  vi.stubGlobal('Worker', WorkerWithLittleMemory);
});
afterEach(() => vi.unstubAllGlobals());

const read = (onRestart = () => {}) =>
  readScan(
    [new File([], 'city.laz')],
    { signal: new AbortController().signal, onProgress: () => {}, onPreview: () => {}, onRestart },
    async ({ summary }) => summary.pointCount,
  );

it('reads a scan again with half as many points until it fits the memory', async () => {
  mostPointsInMemory = 30 * MILLION;
  const onRestart = vi.fn();
  expect(await read(onRestart)).toBe(25 * MILLION);
  expect(limits).toEqual([100 * MILLION, 50 * MILLION, 25 * MILLION]);
  expect(onRestart).toHaveBeenCalledTimes(2);
  expect(workersRunning).toBe(1);
});

it('gives up below five million points and says why', async () => {
  mostPointsInMemory = MILLION;
  await expect(read()).rejects.toThrow('city.laz needs more memory than this browser tab has.');
  expect(limits.at(-1)).toBe(6.25 * MILLION);
  expect(workersRunning).toBe(0);
});
