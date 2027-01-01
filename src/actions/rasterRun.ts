import { useAuthStore } from '../features/auth/store';
import type { StartedRasterOp } from '../features/rasterTools/rasterOps';
import { followRun, useRasterOpRunStore, type RasterOpRun } from '../features/rasterTools/runStore';
import { ActionError } from './registry';

export function checkThatNoneRuns(): void {
  const phase = useRasterOpRunStore.getState().run?.phase;
  if (phase === 'starting' || phase === 'running' || phase === 'computing') {
    throw new ActionError('a raster tool is still running, so ask again when it is done');
  }
}

export function failureOf(run: RasterOpRun | null, result: string): ActionError {
  return new ActionError(run?.phase === 'failed' ? run.reason : `${result} was cancelled`);
}

export async function finishedRasterRun(
  result: string,
  start: () => Promise<StartedRasterOp>,
): Promise<Extract<RasterOpRun, { phase: 'done' }>> {
  if (useAuthStore.getState().token === null) throw new ActionError(`${result} needs an account, so sign in first`);
  checkThatNoneRuns();
  await followRun(start);
  const { run } = useRasterOpRunStore.getState();
  if (run?.phase !== 'done') throw failureOf(run, result);
  return run;
}
