import { useEffect, useRef, useState } from 'react';
import { BoundingSphere, Cartesian3, type Cesium3DTileset } from 'cesium';
import { useTiles3dLayerStore } from '../../store/tiles3dLayers';
import { getActiveCesiumViewer } from '../../viewer/registry';
import { setTilesetStyleInputs } from '../../viewer/tilesetStyle';
import { SEE_THROUGH } from '../elements/changeColors';
import { TiletopiaElementService, listMatchingElements } from '../elements/elementService';
import { tiletopiaAssetId, useElementStore } from '../elements/store';
import type { Clash } from './clashTests';

export const FIRST_COLOR = '#f76707';
export const SECOND_COLOR = '#1c7ed6';

const FLY_SECONDS = 1;
const SHOWN_RADIUS_METRES = 2;

function loadedTilesetOf(assetId: string): Cesium3DTileset | undefined {
  const { layers, loaded } = useTiles3dLayerStore.getState();
  const layer = layers.find(({ url }) => tiletopiaAssetId(url) === assetId);
  return layer && loaded[layer.id];
}

export function useClashInScene({
  clash,
  assetId,
  secondAssetId,
  tileset,
  onError,
}: {
  clash: Clash | null;
  assetId: string;
  secondAssetId: string | undefined;
  tileset: Cesium3DTileset | undefined;
  onError: (failure: unknown) => void;
}): { secondModelMissing: boolean } {
  const idsByAsset = useRef(new Map<string, Promise<string[]>>());
  const [secondModelMissing, setSecondModelMissing] = useState(false);

  useEffect(() => {
    const viewer = getActiveCesiumViewer();
    if (!clash || !secondAssetId || !tileset || !viewer) return;
    let cancelled = false;
    let secondTileset: Cesium3DTileset | undefined;
    const { longitude, latitude, height } = clash.position;
    const center = Cartesian3.fromDegrees(longitude, latitude, height);
    viewer.camera.flyToBoundingSphere(new BoundingSphere(center, SHOWN_RADIUS_METRES), { duration: FLY_SECONDS });

    const seeThrough = async (modelId: string): Promise<Map<string, string>> => {
      const known = idsByAsset.current;
      const reading =
        known.get(modelId) ??
        listMatchingElements(new TiletopiaElementService(modelId), {}).then((rows) => rows.map(({ id }) => id));
      known.set(modelId, reading);
      reading.catch(() => known.delete(modelId));
      return new Map((await reading).map((id) => [id, SEE_THROUGH]));
    };

    const color = async () => {
      const colorById = await seeThrough(assetId);
      if (cancelled) return;
      colorById.set(clash.first.id, FIRST_COLOR);
      if (secondAssetId === assetId) colorById.set(clash.second.id, SECOND_COLOR);
      useElementStore.getState().clearSelection();
      useElementStore.getState().setColorById(colorById);
      if (secondAssetId === assetId) return;

      const found = loadedTilesetOf(secondAssetId);
      setSecondModelMissing(found === undefined);
      if (!found) return;
      const secondColorById = await seeThrough(secondAssetId);
      if (cancelled || found.isDestroyed()) return;
      secondColorById.set(clash.second.id, SECOND_COLOR);
      secondTileset = found;
      setTilesetStyleInputs(found, {
        elements: { selected: new Set(), hidden: new Set(), isolated: null, colorById: secondColorById },
      });
      viewer.scene.requestRender();
    };
    color().catch((failure: unknown) => {
      if (!cancelled) onError(failure);
    });

    return () => {
      cancelled = true;
      setSecondModelMissing(false);
      useElementStore.getState().setColorById(null);
      if (secondTileset && !secondTileset.isDestroyed()) setTilesetStyleInputs(secondTileset, { elements: undefined });
    };
  }, [clash, assetId, secondAssetId, tileset, onError]);

  return { secondModelMissing };
}
