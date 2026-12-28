import { tiletopiaJson } from '../coordination/api';

/** Archives and outlines name an asset by a number, the asset list has its UUID. */
export async function assetNumber(assetId: string): Promise<number> {
  return (await tiletopiaJson<{ id: number }>(`/v1/assets/${encodeURIComponent(assetId)}`)).id;
}
