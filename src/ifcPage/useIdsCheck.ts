import { useEffect, useState } from 'react';
import type { IdsReport, IdsRequest } from './checkIds';
import type { IdsAnswer } from './idsWorker';

export interface IdsCheckState {
  idsFileName: string | null;
  checking: boolean;
  report: IdsReport | null;
  failure: string | null;
}

const NOT_CHECKED: IdsCheckState = { idsFileName: null, checking: false, report: null, failure: null };

function checkInWorker(request: IdsRequest, signal: AbortSignal): Promise<IdsReport> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const worker = new Worker(new URL('./idsWorker.ts', import.meta.url), { type: 'module' });
    signal.addEventListener('abort', () => {
      worker.terminate();
      reject(signal.reason);
    });
    worker.onmessage = ({ data }: MessageEvent<IdsAnswer>) => {
      worker.terminate();
      if (data.kind === 'checked') resolve(data.report);
      else reject(new Error(data.reason));
    };
    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(event.message));
    };
    worker.postMessage(request);
  });
}

export function useIdsCheck(idsFile: File | null, latestIfc: Promise<File> | null): IdsCheckState {
  const [state, setState] = useState(NOT_CHECKED);

  useEffect(() => {
    if (!idsFile || !latestIfc) {
      setState(NOT_CHECKED);
      return;
    }
    const abort = new AbortController();
    const idsFileName = idsFile.name;
    setState(({ report, idsFileName: shownName }) => ({
      idsFileName,
      checking: true,
      report: shownName === idsFileName ? report : null,
      failure: null,
    }));
    latestIfc
      .then((ifcFile) => checkInWorker({ idsFile, ifcFile }, abort.signal))
      .then((report) => setState({ idsFileName, checking: false, report, failure: null }))
      .catch((failure: unknown) => {
        if (abort.signal.aborted) return;
        const reason = failure instanceof Error ? failure.message : String(failure);
        setState({ idsFileName, checking: false, report: null, failure: reason });
      });
    return () => abort.abort();
  }, [idsFile, latestIfc]);

  return state;
}
