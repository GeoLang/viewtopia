import { mapsBeforeSignOn } from '../../offline/db';
import { captureMapOnScreen, restoreMapOnScreen } from '../../projects/mapSync';
import { isLiveDocumentActive } from '../../live/liveStore';
import { randomUuid } from '../../lib/randomUuid';
import { useDrawStore } from '../../store/draw';
import { useMeasureStore } from '../../store/measure';

const HOUR_MS = 60 * 60 * 1000;

async function removeAbandonedMaps(): Promise<void> {
  for (const { id, keptAt } of await mapsBeforeSignOn.getAll()) {
    if (keptAt < Date.now() - HOUR_MS) await mapsBeforeSignOn.remove(id);
  }
}

export async function keepMapBeforeSignOn(): Promise<string> {
  await removeAbandonedMaps();
  const id = randomUuid();
  await mapsBeforeSignOn.put({
    id,
    keptAt: Date.now(),
    onScreen: isLiveDocumentActive() ? null : await captureMapOnScreen(),
    drawnFeatures: useDrawStore.getState().features,
    measurements: useMeasureStore.getState().results,
  });
  return id;
}

export async function restoreMapBeforeSignOn(id: string): Promise<void> {
  const kept = await mapsBeforeSignOn.get(id);
  if (!kept) return;
  if (kept.onScreen) restoreMapOnScreen(kept.onScreen);
  useDrawStore.setState({ features: kept.drawnFeatures });
  useMeasureStore.setState({ results: kept.measurements });
  await mapsBeforeSignOn.remove(id);
}
