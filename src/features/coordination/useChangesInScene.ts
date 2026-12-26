import { useEffect, useState } from 'react';
import { Cesium3DTileset } from 'cesium';
import { loadTileset } from '../../hooks/useTilesets3dCesium';
import { assetUrlWithTileKey } from '../../lib/tiletopiaAssets';
import { getActiveCesiumViewer } from '../../viewer/registry';
import { setTilesetStyleInputs } from '../../viewer/tilesetStyle';
import { CHANGE_GROUPS, SEE_THROUGH, type ChangeGroup } from '../elements/changeColors';
import { TiletopiaElementService, listMatchingElements } from '../elements/elementService';
import { useElementStore } from '../elements/store';
import { mirrorTilesetSection } from '../scene/tilesetSection';
import { readAllElementChanges, type ChangeReport, type ElementChange } from './api';
import { failureText } from './showElementInScene';

export interface ComparedVersions {
  openId: string;
  otherId: string;
  kindMissingFromOpen: 'added' | 'removed';
}

export function comparedVersions(report: ChangeReport, openId: string | undefined): ComparedVersions | null {
  if (openId === report.toAssetId) return { openId, otherId: report.fromAssetId, kindMissingFromOpen: 'removed' };
  if (openId === report.fromAssetId) return { openId, otherId: report.toAssetId, kindMissingFromOpen: 'added' };
  return null;
}

export function changeGroupOf(change: ElementChange): ChangeGroup {
  if (change.kind !== 'changed') return change.kind;
  return change.geometryChanged || change.locationChanged ? 'geometry' : 'data';
}

export type ChangesInScene = { kind: 'off' | 'loading' | 'shown' } | { kind: 'failed'; message: string };

export function useChangesInScene({
  reportId,
  versions,
  openTileset,
}: {
  reportId: string;
  versions: ComparedVersions | null;
  openTileset: Cesium3DTileset | undefined;
}): ChangesInScene {
  const [state, setState] = useState<ChangesInScene>({ kind: 'off' });
  const { openId, otherId, kindMissingFromOpen } = versions ?? {};

  useEffect(() => {
    const viewer = getActiveCesiumViewer();
    if (!openTileset || !viewer || !openId || !otherId) return;
    const cleanups: (() => void)[] = [];
    let cancelled = false;

    const show = async () => {
      const [changes, openElements] = await Promise.all([
        readAllElementChanges(reportId),
        listMatchingElements(new TiletopiaElementService(openId), {}),
      ]);
      if (cancelled) return;
      const colorById = new Map(openElements.map((element) => [element.id, SEE_THROUGH]));
      const missingColorById = new Map<string, string>();
      for (const change of changes) {
        const colors = change.kind === kindMissingFromOpen ? missingColorById : colorById;
        colors.set(change.id, CHANGE_GROUPS[changeGroupOf(change)].color);
      }
      useElementStore.getState().setColorById(colorById);
      cleanups.push(() => useElementStore.getState().setColorById(null));
      if (missingColorById.size === 0) return;

      const url = await assetUrlWithTileKey(`/tiles/v1/assets/${encodeURIComponent(otherId)}/tileset.json`);
      const otherTileset = await loadTileset(url, await Cesium3DTileset.loadJson(url), viewer.scene);
      if (cancelled || viewer.isDestroyed()) {
        otherTileset.destroy();
        return;
      }
      setTilesetStyleInputs(otherTileset, {
        elements: {
          selected: new Set(),
          hidden: new Set(),
          isolated: new Set(missingColorById.keys()),
          colorById: missingColorById,
        },
      });
      viewer.scene.primitives.add(otherTileset);
      const stopMirroring = mirrorTilesetSection({ from: openTileset, to: otherTileset }, () => viewer.scene.requestRender());
      cleanups.push(() => {
        stopMirroring();
        // a renderer switch destroys the viewer and every primitive in it
        if (viewer.isDestroyed()) return;
        viewer.scene.primitives.remove(otherTileset);
        viewer.scene.requestRender();
      });
    };

    setState({ kind: 'loading' });
    show()
      .then(() => {
        if (!cancelled) setState({ kind: 'shown' });
      })
      .catch((failure: unknown) => {
        if (!cancelled) setState({ kind: 'failed', message: failureText(failure) });
      });
    return () => {
      cancelled = true;
      for (const cleanup of cleanups) cleanup();
      setState({ kind: 'off' });
    };
  }, [reportId, openId, otherId, kindMissingFromOpen, openTileset]);

  return state;
}
