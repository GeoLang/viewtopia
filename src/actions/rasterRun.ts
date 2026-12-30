import { useAuthStore } from '../features/auth/store';
import type { StartedRasterOp } from '../features/rasterTools/rasterOps';
import { followRun, useRasterOpRunStore, type RasterOpRun } from '../features/rasterTools/runStore';
import { ActionError } from './registry';

export async function finishedRasterRun(
  result: string,
  start: () => Promise<StartedRasterOp>,
): Promise<Extract<RasterOpRun, { phase: 'done' }>> {
  if (useAuthStore.getState().token === null) throw new ActionError(`${result} needs an account, so sign in first`);
  const phase = useRasterOpRunStore.getState().run?.phase;
  if (phase === 'starting' || phase === 'running') {
    throw new ActionError('a raster tool is still running, so ask again when it is done');
  }
  await followRun(start);
  const { run } = useRasterOpRunStore.getState();
  if (run?.phase === 'failed') throw new ActionError(run.reason);
  if (run?.phase !== 'done') throw new ActionError(`${result} was cancelled`);
  return run;
}
