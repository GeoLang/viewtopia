import type { ImportStatus } from '../../lib/importFiles';
import { getViewBounds, type ViewBounds } from '../../lib/viewBounds';
import { importUrlIntoViewer } from '../dataSources/importIntoViewer';
import { MOST_FEATURES } from '../gisProject/arcgisFeatures';

interface PortalRows {
  name: string;
  attribution: string | null;
  // null counts and loads every row, bounds only the rows inside them
  count: (bounds: ViewBounds | null) => Promise<number>;
  geojsonUrl: (bounds: ViewBounds | null) => string;
}

export async function addRowsToMap({ name, attribution, count, geojsonUrl }: PortalRows): Promise<ImportStatus> {
  const total = await count(null);
  if (total === 0) throw new Error(`${name} has no rows with a place.`);
  const bounds = total > MOST_FEATURES ? getViewBounds() : null;
  if (bounds) {
    const inView = await count(bounds);
    const limit = `${name} has ${total.toLocaleString()} rows, and at most ${MOST_FEATURES.toLocaleString()} are drawn.`;
    if (inView === 0) throw new Error(`${limit} None are inside the map view: move the map to the place you need and add it again.`);
    if (inView > MOST_FEATURES) {
      throw new Error(`${limit} The map view has ${inView.toLocaleString()} of them: zoom in and add it again.`);
    }
  }
  const status = await importUrlIntoViewer(geojsonUrl(bounds), `${name.replaceAll('/', ' ')}.geojson`, (layer) => ({
    ...layer,
    name,
    ...(attribution ? { attribution } : {}),
  }));
  if (!bounds || status.failed) return status;
  return { ...status, text: `${status.text}. Only the rows inside the map view were added, the dataset has ${total.toLocaleString()}.` };
}
