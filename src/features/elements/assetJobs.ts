import { authHeaders, noticeRefusal } from '../../lib/apiAuth';

type AssetJob = Record<string, unknown>;

async function assetJobsNewestFirst(assetId: string): Promise<AssetJob[]> {
  const response = await fetch(`/tiles/v1/assets/${assetId}/jobs`, { headers: authHeaders() });
  noticeRefusal(response.status);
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

export function jobErrorText(job: AssetJob | null): string | null {
  const error = job?.error;
  return typeof error === 'string' && error ? error : null;
}

export async function readTilingWarning(assetId: string): Promise<string | null> {
  const jobs = await assetJobsNewestFirst(assetId);
  // tiletopia keeps the tiles of the job before a cancelled one
  return jobErrorText(jobs.find((job) => !isCancelledJob(job)) ?? null);
}
