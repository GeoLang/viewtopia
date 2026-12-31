import type { ElementRow } from '../features/elements/elementService';
import { flyToElements } from '../features/elements/flyToElements';
import { useElementStore } from '../features/elements/store';
import { useTiles3dLayerStore } from '../store/tiles3dLayers';

export function flyToIfcElements(rows: ElementRow[]): void {
  const { model } = useElementStore.getState();
  const tileset = model && useTiles3dLayerStore.getState().loaded[model.layerId];
  flyToElements(rows, tileset?.modelMatrix);
}
