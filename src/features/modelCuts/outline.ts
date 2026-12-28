import { randomUuid } from '../../lib/randomUuid';
import { useAgentLayerStore } from '../../store/agentLayers';
import { jsonBody, tiletopiaJson } from '../coordination/api';
import { assetNumber } from './assetNumber';

const POLL_MS = 2000;
const OUTLINE_COLOR = '#f59e0b';
const FAILED_STATUSES = ['ERROR', 'DATA_ERROR'];

export async function startOutline(assetId: string): Promise<number> {
  const request = jsonBody('POST', { assetId: await assetNumber(assetId) });
  return (await tiletopiaJson<{ id: number }>('/v1/assets/clipping-polygon', request)).id;
}

export async function addOutlineLayer(outlineNumber: number, assetName: string): Promise<void> {
  for (;;) {
    const { status } = await tiletopiaJson<{ status: string }>(`/v1/assets/${outlineNumber}`);
    if (status === 'COMPLETE') break;
    if (FAILED_STATUSES.includes(status)) {
      throw new Error(`The outline of ${assetName} was not made. Its row in the list says why.`);
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  const { url } = await tiletopiaJson<{ url: string }>(`/v1/assets/${outlineNumber}/endpoint`);
  // tiletopia writes its public address into the url, and the viewer reads through its own
  const { pathname, search } = new URL(url, window.location.origin);
  useAgentLayerStore.getState().addLayer({
    id: randomUuid(),
    name: `Outline of ${assetName}`,
    color: OUTLINE_COLOR,
    geojson: await tiletopiaJson<GeoJSON.FeatureCollection>(`${pathname}${search}`),
  });
}
