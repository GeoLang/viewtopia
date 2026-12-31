import type { Viewer } from 'cesium';
import { useAppStore } from '../store/app';
import { getActiveCesiumViewer } from './registry';

const GLOBE_POLL_MS = 100;
const LONGEST_GLOBE_START_MS = 30_000;

export async function showCesiumGlobe(): Promise<Viewer> {
  const { setRenderer, setActiveTab } = useAppStore.getState();
  setRenderer('cesium');
  setActiveTab('globe');
  for (let waited = 0; waited < LONGEST_GLOBE_START_MS; waited += GLOBE_POLL_MS) {
    const globe = getActiveCesiumViewer();
    if (globe) return globe;
    await new Promise((resolve) => setTimeout(resolve, GLOBE_POLL_MS));
  }
  throw new Error('The globe did not start. Pick Cesium under Basemap & renderer.');
}
