import { DOMParser } from '@xmldom/xmldom';
import { checkIds, type IdsReport, type IdsRequest } from './checkIds';

// browsers have no DOMParser in workers, and @ifc-lite/ids reads the IDS with the global one
Object.assign(self, { DOMParser });

export type IdsAnswer = { kind: 'checked'; report: IdsReport } | { kind: 'failed'; reason: string };

self.onmessage = async ({ data: request }: MessageEvent<IdsRequest>) => {
  let answer: IdsAnswer;
  try {
    answer = { kind: 'checked', report: await checkIds(request) };
  } catch (failure) {
    answer = { kind: 'failed', reason: failure instanceof Error ? failure.message : String(failure) };
  }
  self.postMessage(answer);
};
