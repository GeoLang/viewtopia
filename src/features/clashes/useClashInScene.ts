import { useEffect, useRef, useState } from 'react';
import { BoundingSphere, Cartesian3 } from 'cesium';
import { useTiles3dLayerStore } from '../../store/tiles3dLayers';
import { getActiveCesiumViewer } from '../../viewer/registry';
import { SEE_THROUGH } from '../elements/changeColors';
import { TiletopiaElementService, listMatchingElements } from '../elements/elementService';
import { tiletopiaAssetId, useElementStore, type ModelAppearance } from '../elements/store';
import type { Clash } from './clashTests';

export const FIRST_COLOR = '#f76707';
export const SECOND_COLOR = '#1c7ed6';

const FLY_SECONDS = 1;
const SHOWN_RADIUS_METRES = 2;

function loadedLayerIdOf(assetId: string): string | undefined {
  const { layers, loaded } = useTiles3dLayerStore.getState();
  return layers.find(({ id, url }) => loaded[id] && tiletopiaAssetId(url) === assetId)?.id;
}

export function useClashInScene({
  clash,
  firstAssetId,
  secondAssetId,
  otherAssetIds,
  canShowInScene,
  onError,
}: {
  clash: Clash | null;
  firstAssetId: string;
  secondAssetId: string | undefined;
  otherAssetIds: string[];
  canShowInScene: boolean;
  onError: (failure: unknown) => void;
}): { secondModelMissing: boolean } {
  const idsByAsset = useRef(new Map<string, Promise<string[]>>());
  const [secondModelMissing, setSecondModelMissing] = useState(false);
  const joinedOtherIds = otherAssetIds.join(' ');

  useEffect(() => {
    const viewer = getActiveCesiumViewer();
    if (!clash || !secondAssetId || !canShowInScene || !viewer) return;
    let cancelled = false;
    const { longitude, latitude, height } = clash.position;
    const center = Cartesian3.fromDegrees(longitude, latitude, height);
    viewer.camera.flyToBoundingSphere(new BoundingSphere(center, SHOWN_RADIUS_METRES), { duration: FLY_SECONDS });
    setSecondModelMissing(loadedLayerIdOf(secondAssetId) === undefined);

    const elementIdsOf = (assetId: string): Promise<string[]> => {
      const known = idsByAsset.current;
      const reading =
        known.get(assetId) ??
        listMatchingElements(new TiletopiaElementService(assetId), {}).then((rows) => rows.map(({ id }) => id));
      known.set(assetId, reading);
      reading.catch(() => known.delete(assetId));
      return reading;
    };

    const color = async () => {
      const assetIds = new Set([firstAssetId, secondAssetId, ...joinedOtherIds.split(' ')]);
      const appearances = new Map<string, ModelAppearance>();
      await Promise.all(
        [...assetIds].map(async (assetId) => {
          const layerId = loadedLayerIdOf(assetId);
          if (layerId === undefined) return;
          const colorById = new Map((await elementIdsOf(assetId)).map((id) => [id, SEE_THROUGH]));
          if (assetId === firstAssetId) colorById.set(clash.first.id, FIRST_COLOR);
          if (assetId === secondAssetId) colorById.set(clash.second.id, SECOND_COLOR);
          appearances.set(layerId, { colorById, notBuilt: new Set() });
        }),
      );
      if (cancelled) return;
      useElementStore.getState().clearSelection();
      useElementStore.getState().setAppearances(appearances);
      viewer.scene.requestRender();
    };
    color().catch((failure: unknown) => {
      if (!cancelled) onError(failure);
    });

    return () => {
      cancelled = true;
      setSecondModelMissing(false);
      useElementStore.getState().setAppearances(new Map());
    };
  }, [clash, firstAssetId, secondAssetId, joinedOtherIds, canShowInScene, onError]);

  return { secondModelMissing };
}
