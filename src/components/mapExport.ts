import { notifications } from '@mantine/notifications';
import { mapImageWithAttributions, viewerAttributions } from '../features/attribution/attributions';
import { rasterTiles } from '../hooks/basemapTiles';
import { useAppStore } from '../store/app';
import { leafletMapImage } from './leafletMapImage';

async function viewerMapImage(): Promise<HTMLCanvasElement> {
  const { activeTab, basemap, customBasemap } = useAppStore.getState();
  if (activeTab === 'map') {
    const container = document.getElementById('leaflet-container');
    if (!container) throw new Error('the 2D map is not on the page');
    const basemapAttribution = rasterTiles(basemap, customBasemap)?.attr;
    return leafletMapImage(container, [
      ...viewerAttributions(),
      ...(basemapAttribution ? [basemapAttribution] : []),
    ]);
  }
  const canvas = document.querySelector<HTMLCanvasElement>(
    '#cesium-container canvas, #maplibre-container canvas',
  );
  if (!canvas) throw new Error('no map has been drawn yet');
  return mapImageWithAttributions(canvas);
}

export async function exportMapPng(): Promise<void> {
  try {
    const image = await viewerMapImage();
    const link = document.createElement('a');
    link.download = `viewtopia-${Date.now()}.png`;
    link.href = image.toDataURL('image/png');
    link.click();
  } catch (error) {
    notifications.show({
      title: 'Export PNG failed',
      message: error instanceof Error ? error.message : String(error),
      color: 'red',
    });
  }
}
