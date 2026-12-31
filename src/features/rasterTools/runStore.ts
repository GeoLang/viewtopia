import { create } from 'zustand';
import {
  cancelRasterOpJob,
  hasFeatures,
  RasterToolError,
  readFeatureSummary,
  readRasterOpJob,
  readRasterTileJson,
  type RasterOpJob,
  type RasterOpSummary,
  type StartedRasterOp,
} from './rasterOps';
import { readCleanedScan } from '../lidar/scanOps';
import { drawFeatureResult, drawPointCloudResult, drawRasterResult } from './showOnMap';

const POLL_INTERVAL_MS = 1000;

export type RasterOpRun =
  | { phase: 'starting' }
  | { phase: 'running'; started: StartedRasterOp; status: RasterOpJob['status']; progress: number; isCancelling: boolean }
  // in the browser
  | { phase: 'computing' }
  | { phase: 'computed'; name: string; file: File; summary: RasterOpSummary }
  | { phase: 'cancelled' }
  | { phase: 'failed'; reason: string; finestCellSize: number | null }
  | { phase: 'done'; started: StartedRasterOp; summary: RasterOpSummary; drawingProblem: string | null };

// outside the panel, so a run goes on and its result is drawn after the panel is closed
export const useRasterOpRunStore = create<{ run: RasterOpRun | null }>(() => ({ run: null }));

const setRun = (run: RasterOpRun | null) => useRasterOpRunStore.setState({ run });

export const forgetRasterOpRun = () => setRun(null);

const reasonOf = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure));

async function readJobAgainAfterServerErrors(jobId: string): Promise<RasterOpJob | null> {
  try {
    return await readRasterOpJob(jobId);
  } catch (failure) {
    const isServerError = failure instanceof RasterToolError && (failure.status === 0 || failure.status >= 500);
    if (!isServerError) throw failure;
    return null;
  }
}

async function endedJob(started: StartedRasterOp): Promise<RasterOpJob> {
  for (;;) {
    const job = await readJobAgainAfterServerErrors(started.job_id);
    if (job && job.status !== 'queued' && job.status !== 'running') return job;
    const { run } = useRasterOpRunStore.getState();
    if (job && run?.phase === 'running') setRun({ ...run, status: job.status, progress: job.progress });
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
}

async function shownResult(started: StartedRasterOp): Promise<RasterOpRun> {
  if (started.asset_type === 'imagery') {
    const { bounds, summary } = await readRasterTileJson(started.id);
    if (!summary) throw new Error(`${started.name} has no summary`);
    drawRasterResult(started, bounds);
    return { phase: 'done', started, summary, drawingProblem: null };
  }
  if (started.asset_type === 'pointcloud') {
    const summary = await readCleanedScan(started.id);
    return { phase: 'done', started, summary, drawingProblem: await drawPointCloudResult(started) };
  }
  const summary = await readFeatureSummary(started.id);
  if ((summary.kind === 'features' || summary.kind === 'buildings') && summary.count === 0) {
    return { phase: 'done', started, summary, drawingProblem: null };
  }
  if (summary.kind === 'report' && !(await hasFeatures(started))) {
    return { phase: 'done', started, summary, drawingProblem: null };
  }
  const drawingProblem = await drawFeatureResult(started, summary).then(() => null, reasonOf);
  return { phase: 'done', started, summary, drawingProblem };
}

// null when the run ended before the scan was stored
async function scanWithoutTiles(started: StartedRasterOp, reason: string): Promise<RasterOpRun | null> {
  if (started.asset_type !== 'pointcloud') return null;
  try {
    const summary = await readCleanedScan(started.id);
    const drawingProblem = `The scan is stored and can be downloaded, but it cannot be drawn: ${reason}`;
    return { phase: 'done', started, summary, drawingProblem };
  } catch (failure) {
    if (failure instanceof RasterToolError) return null;
    throw failure;
  }
}

export async function followRun(start: () => Promise<StartedRasterOp>): Promise<void> {
  setRun({ phase: 'starting' });
  try {
    const started = await start();
    setRun({ phase: 'running', started, status: 'queued', progress: 0, isCancelling: false });
    const { status, error } = await endedJob(started);
    if (status === 'cancelled') setRun({ phase: 'cancelled' });
    else if (status === 'done') setRun(await shownResult(started));
    else {
      const reason = error ?? 'The server gave no reason.';
      const failed: RasterOpRun = { phase: 'failed', reason, finestCellSize: null };
      setRun((await scanWithoutTiles(started, reason)) ?? failed);
    }
  } catch (failure) {
    const finestCellSize = failure instanceof RasterToolError ? failure.finestCellSize : null;
    setRun({ phase: 'failed', reason: reasonOf(failure), finestCellSize });
  }
}

export async function cancelRasterOpRun(): Promise<void> {
  const { run } = useRasterOpRunStore.getState();
  if (run?.phase !== 'running') return;
  setRun({ ...run, isCancelling: true });
  try {
    await cancelRasterOpJob(run.started.job_id);
  } catch (failure) {
    const { run: current } = useRasterOpRunStore.getState();
    if (current?.phase === 'running') setRun({ ...current, isCancelling: false });
    throw failure;
  }
}
