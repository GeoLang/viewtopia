import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useIdsCheck } from '../../src/ifcPage/useIdsCheck';

const startWorker = vi.fn();

class FakeWorker {
  onmessage: ((event: MessageEvent) => void) | null = null;
  terminate = vi.fn();
  postMessage = vi.fn();
  constructor() {
    startWorker(this);
  }
}

vi.stubGlobal('Worker', FakeWorker);
afterEach(() => startWorker.mockClear());

const IDS = new File([''], 'doors.ids');
const IFC = new File([''], 'house.ifc');
const LATEST_IFC = Promise.resolve(IFC);
const REPORT = { title: 'Door rules', mistakesInTheIds: [], specifications: [] };

it('shows the report of the latest IFC', async () => {
  const { result } = renderHook(() => useIdsCheck(IDS, LATEST_IFC));
  await act(async () => {});
  expect(result.current).toMatchObject({ idsFileName: 'doors.ids', checking: true, report: null });

  const worker: FakeWorker = startWorker.mock.calls[0][0];
  await act(async () => worker.onmessage?.(new MessageEvent('message', { data: { kind: 'checked', report: REPORT } })));

  expect(worker.postMessage).toHaveBeenCalledWith({ idsFile: IDS, ifcFile: IFC });
  expect(result.current).toMatchObject({ checking: false, report: REPORT, failure: null });
});

it('starts no check when the model closes before its edited IFC is written', async () => {
  let finishWriting: (file: File) => void = () => {};
  const beingWritten = new Promise<File>((resolve) => {
    finishWriting = resolve;
  });
  const { rerender, result } = renderHook(({ latestIfc }) => useIdsCheck(IDS, latestIfc), {
    initialProps: { latestIfc: beingWritten as Promise<File> | null },
  });

  rerender({ latestIfc: null });
  await act(async () => finishWriting(IFC));

  expect(startWorker).not.toHaveBeenCalled();
  expect(result.current.report).toBeNull();
});
