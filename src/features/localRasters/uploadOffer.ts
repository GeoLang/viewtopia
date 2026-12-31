import { create } from 'zustand';
import { changeLayers } from '../../store/layerHistory';
import { useOgcLayerStore } from '../../store/ogcLayers';
import { randomUuid } from '../../lib/randomUuid';
import type { DataFile } from '../gisProject/filePaths';
import type { RasterSource } from '../gisProject/gisProject';
import { projectRaster } from '../gisProject/rasterUpload';
import type { LocalRaster } from './localRasters';

export interface OfferedRaster {
  name: string;
  source: RasterSource;
  files: DataFile[];
  // why the browser does not draw it, null for a layer that it draws
  reason: string | null;
  // the layer that the uploaded one replaces
  layerId: string | null;
}

interface RasterUploadState {
  // the first one is shown
  offers: OfferedRaster[];
  isUploading: boolean;
  problem: string | null;
  offer: (raster: OfferedRaster) => void;
  dismiss: () => void;
  upload: () => Promise<void>;
}

function drawUploaded({ name, layerId }: OfferedRaster, url: string, bounds: LocalRaster['bounds']): void {
  const { layers, putLayer } = useOgcLayerStore.getState();
  const replaced = layers.find(({ id }) => id === layerId);
  changeLayers(() =>
    putLayer({
      id: layerId ?? randomUuid(),
      name: replaced?.name ?? name,
      type: 'xyz',
      url,
      bounds,
      visible: replaced?.visible,
      opacity: replaced?.opacity,
    }),
  );
}

export const useRasterUploadStore = create<RasterUploadState>((set, get) => ({
  offers: [],
  isUploading: false,
  problem: null,
  offer: (raster) => set(({ offers }) => ({ offers: [...offers, raster] })),
  dismiss: () => set(({ offers }) => ({ offers: offers.slice(1), problem: null })),
  upload: async () => {
    const [raster] = get().offers;
    set({ isUploading: true, problem: null });
    try {
      const uploaded = await projectRaster(raster.source, raster.files);
      if (!uploaded) throw new Error('The file is no longer there.');
      drawUploaded(raster, uploaded.tilesUrl, uploaded.bounds);
      get().dismiss();
    } catch (failure) {
      set({ problem: failure instanceof Error ? failure.message : String(failure) });
    } finally {
      set({ isUploading: false });
    }
  },
}));

export function offerUpload({ name, source, files }: LocalRaster, layerId: string): void {
  useRasterUploadStore.getState().offer({ name, source, files, reason: null, layerId });
}
