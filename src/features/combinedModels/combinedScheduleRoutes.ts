import { useTiles3dLayerStore } from '../../store/tiles3dLayers';
import { jsonBody, tiletopiaFetch, tiletopiaJson, withQuery } from '../coordination/api';
import { tiletopiaAssetId } from '../elements/store';
import type { LinkedElements, ScheduleRoutes } from '../schedule/schedule';
import { combinedModelPath } from './combinedModelsApi';

interface LinkedCombinedModel {
  baseAssetId: string;
  assetId: string | null;
  name: string | null;
  linked: LinkedElements | null;
  notLinkedBecause: string | null;
}

function layerIdOf(assetId: string): string {
  const { layers } = useTiles3dLayerStore.getState();
  return layers.find(({ url }) => tiletopiaAssetId(url) === assetId)?.id ?? assetId;
}

export function combinedScheduleRoutes(combinedId: string): ScheduleRoutes {
  const path = `${combinedModelPath(combinedId)}/schedule`;
  return {
    read: () => tiletopiaJson(path),
    readLinked: async () => {
      const { models, missingTaskIds } = await tiletopiaJson<{
        models: LinkedCombinedModel[];
        missingTaskIds: string[];
      }>(`${path}/elements`);
      return {
        models: models.flatMap(({ assetId, linked }) =>
          assetId !== null && linked ? [{ layerId: layerIdOf(assetId), ...linked }] : [],
        ),
        missingTaskIds,
        leftOut: models.flatMap(({ baseAssetId, name, notLinkedBecause }) =>
          notLinkedBecause === null ? [] : [{ name: name ?? baseAssetId, reason: notLinkedBecause }],
        ),
      };
    },
    upload: async (file) => {
      await tiletopiaFetch(withQuery(path, { fileName: file.name }), { method: 'PUT', body: file });
    },
    remove: async () => {
      await tiletopiaFetch(path, { method: 'DELETE' });
    },
    saveLinks: async (links) => {
      await tiletopiaFetch(`${path}/links`, jsonBody('PUT', links));
    },
  };
}
