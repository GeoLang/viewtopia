import { jsonBody, saveDownloadedFile, tiletopiaFetch, tiletopiaJson } from '../coordination/api';
import { assetNumber } from './assetNumber';

export type CutFormat = 'GLTF' | 'TILESET';

export interface Cut {
  id: number;
  name: string;
  format: CutFormat;
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETE' | 'ERROR';
  bytesArchived: number;
  error?: string;
}

export const isUnfinishedCut = ({ status }: Cut) =>
  status === 'NOT_STARTED' || status === 'IN_PROGRESS';

export async function listCuts(): Promise<Cut[]> {
  return (await tiletopiaJson<{ items: Cut[] }>('/v1/archives?clipped=true&sortOrder=DESC')).items;
}

export async function startCut({
  assetIds,
  name,
  area,
  format,
}: {
  assetIds: string[];
  name: string;
  area: GeoJSON.Polygon;
  format: CutFormat;
}): Promise<void> {
  const request = {
    name,
    assetIds: await Promise.all(assetIds.map(assetNumber)),
    type: 'CLIP_POLYGON',
    format,
    clipPolygon: {
      type: 'Polygon',
      coordinates: area.coordinates.map((ring) => ring.map(([lng, lat]) => [lng, lat])),
    },
  };
  await tiletopiaFetch('/v1/archives', jsonBody('POST', request));
}

export async function deleteCut(id: number): Promise<void> {
  await tiletopiaFetch(`/v1/archives/${id}`, { method: 'DELETE' });
}

export async function downloadCut(cut: Cut): Promise<void> {
  const response = await tiletopiaFetch(`/v1/archives/${cut.id}/download`);
  const extension = cut.format === 'GLTF' ? 'glb' : 'zip';
  saveDownloadedFile({ name: `${cut.name}.${extension}`, blob: await response.blob() });
}
