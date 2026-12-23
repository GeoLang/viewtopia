import { notifications } from '@mantine/notifications';
import { mapImageAttributions, mapImageWithAttributions } from '../features/attribution/attributions';
import { activeMapCapture } from '../features/printLayout/capture';
import { useAppStore } from '../store/app';
import { leafletMapImage } from './leafletMapImage';

async function viewerMapImage(): Promise<HTMLCanvasElement> {
  if (useAppStore.getState().activeTab === 'map') {
    const container = document.getElementById('leaflet-container');
    if (!container) throw new Error('the 2D map is not on the page');
    return leafletMapImage(container, mapImageAttributions());
  }
  const capture = activeMapCapture();
  if (!capture) throw new Error('no map has been drawn yet');
  // browsers clear a WebGL canvas after showing it
  capture.renderFrame();
  return mapImageWithAttributions(capture.canvas());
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
