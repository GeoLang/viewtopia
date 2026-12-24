import { create } from 'zustand';
import type { DataSource, Viewer } from 'cesium';

interface OpenDocumentAsset {
  viewer: Viewer;
  dataSource: DataSource;
}

interface OpenDocumentAssetState {
  openAssets: Record<string, OpenDocumentAsset>;
  putOpenAsset: (assetId: string, openAsset: OpenDocumentAsset) => void;
  closeAsset: (assetId: string) => void;
}

export const useOpenDocumentAssetStore = create<OpenDocumentAssetState>((set, get) => ({
  openAssets: {},

  putOpenAsset: (assetId, openAsset) =>
    set((state) => ({ openAssets: { ...state.openAssets, [assetId]: openAsset } })),

  closeAsset: (assetId) => {
    const { [assetId]: closing, ...stillOpen } = get().openAssets;
    if (!closing) return;
    if (!closing.viewer.isDestroyed()) closing.viewer.dataSources.remove(closing.dataSource, true);
    set({ openAssets: stillOpen });
  },
}));
