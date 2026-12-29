import type { Tiles3dLayer } from '../../store/tiles3dLayers';
import { useTiles3dLayerStore } from '../../store/tiles3dLayers';
import { ModelClashes } from '../clashes/ModelClashes';
import { isIfcFileName, tiletopiaAssetId } from '../elements/store';
import type { CombinedModel } from './combinedModelsApi';

export function CombinedClashes({
  combined,
  modelLayers,
  canEdit,
  onError,
  clearError,
}: {
  combined: CombinedModel;
  modelLayers: Tiles3dLayer[];
  canEdit: boolean;
  onError: (failure: unknown) => void;
  clearError: () => void;
}) {
  const loaded = useTiles3dLayerStore((state) => state.loaded);
  const models = combined.models.flatMap(({ baseAssetId, newest }) => {
    if (!newest || !isIfcFileName(newest.name)) return [];
    const layer = modelLayers.find(({ url }) => tiletopiaAssetId(url) === newest.id);
    return [{ assetId: newest.id, baseAssetId, name: newest.name, tileset: layer && loaded[layer.id] }];
  });
  if (models.length === 0) return null;
  return <ModelClashes models={models} canEdit={canEdit} onError={onError} clearError={clearError} />;
}
