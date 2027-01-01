import { isViewHeld } from '../lib/heldView';
import { loadedTileset, useTiles3dLayerStore, type Tiles3dLayer } from '../store/tiles3dLayers';
import { flyToTileset } from './flyToTileset';
import { showCesiumGlobe } from './showCesiumGlobe';

async function modelOnGlobe(layerId: string) {
  const globe = await showCesiumGlobe();
  const tileset = await loadedTileset(layerId);
  if (!tileset) throw new Error('The layer failed to load. Its row in Layers says why.');
  return { globe, tileset };
}

export async function flyToModel(layerId: string): Promise<void> {
  const { globe, tileset } = await modelOnGlobe(layerId);
  await flyToTileset(globe, tileset);
}

export async function addModelToGlobe(layer: Tiles3dLayer): Promise<void> {
  useTiles3dLayerStore.getState().putLayer(layer);
  const { globe, tileset } = await modelOnGlobe(layer.id);
  if (!isViewHeld()) await flyToTileset(globe, tileset);
}
