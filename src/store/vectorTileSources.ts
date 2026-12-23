import { create } from 'zustand';
import { getActiveMapLibre } from '../viewer/registry';
import { useDatasetSchemaStore } from './datasetSchemas';

export interface VectorTileSource {
  id: string;
  name: string;
  url: string;
  sourceLayer: string;
  datasetId: string;
  layerIds: string[];
  imageIds: string[];
  attribution?: string;
}

interface VectorTileSourceState {
  sources: VectorTileSource[];
  addSource: (source: VectorTileSource) => void;
  removeSource: (id: string) => void;
}

export const useVectorTileSourceStore = create<VectorTileSourceState>((set) => ({
  sources: [],
  addSource: (source) => set((s) => ({ sources: [...s.sources, source] })),
  removeSource: (id) => set((s) => ({ sources: s.sources.filter((source) => source.id !== id) })),
}));

export function forgetSource({ id, datasetId }: VectorTileSource): void {
  const store = useVectorTileSourceStore.getState();
  store.removeSource(id);
  const isDatasetStillDrawn = store.sources.some(
    (other) => other.id !== id && other.datasetId === datasetId,
  );
  if (datasetId && !isDatasetStillDrawn) {
    useDatasetSchemaStore.getState().forgetDataset(datasetId);
  }
}

export function removeVectorTileSource(source: VectorTileSource): void {
  const map = getActiveMapLibre();
  if (map) {
    for (const layerId of source.layerIds) {
      if (map.getLayer(layerId)) map.removeLayer(layerId);
    }
    for (const imageId of source.imageIds) {
      if (map.hasImage(imageId)) map.removeImage(imageId);
    }
    if (map.getSource(source.id)) map.removeSource(source.id);
  }
  forgetSource(source);
}
