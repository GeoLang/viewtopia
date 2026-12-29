import { afterAll, afterEach } from 'vitest';
import { cleanup, configure } from '@testing-library/react';

// a tree left mounted at file teardown keeps a react scheduler task queued,
// which then reads `window` after jsdom is gone (flaked twice on macos CI)
afterEach(cleanup);

// mantine transitions can leave a timer running after unmount, which then sets state after jsdom is gone
const startTimeout = globalThis.setTimeout;
const startedTimeouts: ReturnType<typeof setTimeout>[] = [];
globalThis.setTimeout = Object.assign((...parameters: Parameters<typeof startTimeout>) => {
  const timeout = startTimeout(...parameters);
  startedTimeouts.push(timeout);
  return timeout;
}, startTimeout);
afterAll(() => startedTimeouts.forEach((timeout) => clearTimeout(timeout)));

// the one second default gave up on a mocked fetch chain with ninety-six busy loops on sixteen cores
configure({ asyncUtilTimeout: 10000 });
