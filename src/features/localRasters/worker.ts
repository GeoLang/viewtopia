import { rasterOperations } from './rasterOperations';

self.onmessage = async (event: MessageEvent<{ id: number; op: string; args: never[] }>) => {
  const { id, op, args } = event.data;
  try {
    const result = await rasterOperations[op](...args);
    self.postMessage({ id, ok: true, result }, { transfer: result instanceof Uint8ClampedArray ? [result.buffer] : [] });
  } catch (failure) {
    self.postMessage({ id, ok: false, error: failure instanceof Error ? failure.message : String(failure) });
  }
};
