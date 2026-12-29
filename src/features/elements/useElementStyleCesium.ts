import { useEffect, useRef } from 'react';
import type { Cesium3DTileset } from 'cesium';
import { repaintPickedTileFeature } from '../../hooks/useFeaturePickerCesium';
import { useTiles3dLayerStore } from '../../store/tiles3dLayers';
import { setTilesetStyleInputs } from '../../viewer/tilesetStyle';
import { useElementStore, type ModelElementSets } from './store';

export function useElementStyleCesium() {
  const layerId = useElementStore((state) => state.model?.layerId);
  const selected = useElementStore((state) => state.selected);
  const hidden = useElementStore((state) => state.hidden);
  const isolated = useElementStore((state) => state.isolated);
  const failed = useElementStore((state) => state.failed);
  const colorById = useElementStore((state) => state.colorById);
  const suppressed = useElementStore((state) => state.suppressed);
  const notBuilt = useElementStore((state) => state.notBuilt);
  const loaded = useTiles3dLayerStore((state) => state.loaded);
  const setsOfOtherModels = useElementStore((state) => state.setsOfOtherModels);
  const styledRef = useRef<Cesium3DTileset | null>(null);
  const otherStyledRef = useRef(new Map<Cesium3DTileset, ModelElementSets>());

  useEffect(() => {
    const tileset = layerId === undefined ? undefined : loaded[layerId];
    const previous = styledRef.current;
    if (previous && previous !== tileset && !previous.isDestroyed()) {
      setTilesetStyleInputs(previous, { elements: undefined });
    }
    styledRef.current = tileset ?? null;
    if (!tileset || tileset.isDestroyed()) return;
    const nothingToStyle =
      selected.size === 0 &&
      hidden.size === 0 &&
      isolated === null &&
      failed.size === 0 &&
      colorById === null &&
      suppressed.size === 0 &&
      notBuilt.size === 0;
    setTilesetStyleInputs(tileset, {
      elements: nothingToStyle ? undefined : { selected, hidden, isolated, failed, colorById, suppressed, notBuilt },
    });
    // Cesium re-evaluates every feature's colour for a new style, which takes off a colour set on one feature
    repaintPickedTileFeature();
  }, [layerId, selected, hidden, isolated, failed, colorById, suppressed, notBuilt, loaded]);

  useEffect(() => {
    const styled = new Map<Cesium3DTileset, ModelElementSets>();
    for (const [otherLayerId, sets] of setsOfOtherModels) {
      const tileset = loaded[otherLayerId];
      if (!tileset || tileset.isDestroyed()) continue;
      if (sets.selected.size > 0 || sets.hidden.size > 0 || sets.isolated !== null) styled.set(tileset, sets);
    }
    for (const tileset of otherStyledRef.current.keys()) {
      if (styled.has(tileset) || tileset.isDestroyed() || tileset === styledRef.current) continue;
      setTilesetStyleInputs(tileset, { elements: undefined });
    }
    for (const [tileset, sets] of styled) {
      const drawn = otherStyledRef.current.get(tileset);
      const isDrawn =
        drawn?.selected === sets.selected && drawn.hidden === sets.hidden && drawn.isolated === sets.isolated;
      if (!isDrawn) setTilesetStyleInputs(tileset, { elements: sets });
    }
    otherStyledRef.current = styled;
  }, [setsOfOtherModels, loaded]);
}
