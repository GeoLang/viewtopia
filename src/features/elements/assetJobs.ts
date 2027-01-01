import { authHeaders, noticeRefusal } from '../../lib/apiAuth';

export type AssetJob = Record<string, unknown>;

const NOT_FOUND = 404;

async function assetJobsNewestFirst(assetId: string): Promise<AssetJob[]> {
  const response = await fetch(`/tiles/v1/assets/${assetId}/jobs`, { headers: authHeaders() });
  noticeRefusal(response.status);
  // tiletopia answers 404 for the jobs of another account's asset, whose elements a tile key still opens
  if (response.status === NOT_FOUND) return [];
  if (!response.ok) throw new Error(`The tiling job could not be read (HTTP ${response.status}).`);
  const jobs: unknown = await response.json();
  return Array.isArray(jobs) ? jobs : [];
}

export async function newestAssetJob(assetId: string): Promise<AssetJob | null> {
  return (await assetJobsNewestFirst(assetId))[0] ?? null;
}

export function isCancelledJob(job: AssetJob | null): boolean {
  return job?.status === 'cancelled';
}

export function isUnfinishedJob(job: AssetJob): boolean {
  return job.status === 'queued' || job.status === 'running';
}

export function jobErrorText(job: AssetJob | null): string | null {
  const error = job?.error;
  return typeof error === 'string' && error ? error : null;
}

export async function readTilingWarning(assetId: string): Promise<string | null> {
  const jobs = await assetJobsNewestFirst(assetId);
  // tiletopia keeps the tiles of the job before a cancelled one
  return jobErrorText(jobs.find((job) => !isCancelledJob(job)) ?? null);
}

const POLL_MS = 3000;

export async function untilTiled(assetId: string): Promise<void> {
  for (;;) {
    const response = await fetch(`/tiles/v1/assets/${assetId}`, { headers: authHeaders() }).catch(() => null);
    if (response) noticeRefusal(response.status);
    // tiling outlasts network drops and restarts of the server
    if (response && response.status < 500) {
      if (!response.ok) throw new Error(`the asset service answered HTTP ${response.status}`);
      const { status } = (await response.json()) as { status: string };
      if (status === 'ready') return;
      if (status === 'error') throw new Error(jobErrorText(await newestAssetJob(assetId)) ?? 'the server could not tile it');
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}
