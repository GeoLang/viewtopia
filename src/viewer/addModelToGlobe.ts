import { loadedTileset, useTiles3dLayerStore, type Tiles3dLayer } from '../store/tiles3dLayers';
import { flyToTileset } from './flyToTileset';
import { showCesiumGlobe } from './showCesiumGlobe';

export async function addModelToGlobe(layer: Tiles3dLayer): Promise<void> {
  useTiles3dLayerStore.getState().putLayer(layer);
  const globe = await showCesiumGlobe();
  const tileset = await loadedTileset(layer.id);
  if (!tileset) throw new Error(`${layer.name} failed to load. Its layer row says why.`);
  await flyToTileset(globe, tileset);
}
