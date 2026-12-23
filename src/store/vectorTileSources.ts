import { create } from 'zustand';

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
