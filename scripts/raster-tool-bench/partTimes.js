const channel = new BroadcastChannel('raster-tool-part-times');

const now = () => performance.timeOrigin + performance.now();

export function timed(part, work) {
  return (...settings) => {
    const start = now();
    const finished = (result) => {
      channel.postMessage({ part, start, end: now() });
      return result;
    };
    const result = work(...settings);
    return result instanceof Promise ? result.then(finished) : finished(result);
  };
}

export const timedClass = (part, Original) =>
  new Proxy(Original, { construct: timed(part, (_, settings) => new Original(...settings)) });
