import type { ImportStatus } from '../../lib/importFiles';
import type { ViewBounds } from '../../lib/viewBounds';
import { limitToView } from '../dataSources/limitToView';
import { importUrlIntoViewer } from '../dataSources/importIntoViewer';

interface PortalRows {
  name: string;
  attribution: string | null;
  // null counts and loads every row, bounds only the rows inside them
  count: (bounds: ViewBounds | null) => Promise<number>;
  geojsonUrl: (bounds: ViewBounds | null) => string;
}

export async function addRowsToMap({ name, attribution, count, geojsonUrl }: PortalRows): Promise<ImportStatus> {
  const total = await count(null);
  if (total === 0) throw new Error('It has no rows with a place.');
  const { bounds, note } = await limitToView({ unit: 'rows', total, countInside: count });
  const status = await importUrlIntoViewer(geojsonUrl(bounds), `${name.replaceAll('/', ' ')}.geojson`, (layer) => ({
    ...layer,
    name,
    ...(attribution ? { attribution } : {}),
  }));
  return status.failed ? status : { ...status, text: `${status.text}${note}` };
}
