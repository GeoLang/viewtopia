import { useTiles3dLayerStore } from '../../store/tiles3dLayers';
import { jsonBody, tiletopiaFetch, withQuery } from '../coordination/api';
import { tiletopiaAssetId } from '../elements/store';
import type { LinkedElements, ScheduleRoutes } from '../schedule/schedule';
import { combinedModelPath, readOfCombinedModel, type CombinedModel } from './combinedModelsApi';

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

export function combinedScheduleRoutes(combined: CombinedModel): ScheduleRoutes {
  const path = `${combinedModelPath(combined.id)}/schedule`;
  return {
    read: () => readOfCombinedModel(combined, 'schedule'),
    readLinked: async () => {
      const { models, missingTaskIds } = await readOfCombinedModel<{
        models: LinkedCombinedModel[];
        missingTaskIds: string[];
      }>(combined, 'schedule/elements');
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
