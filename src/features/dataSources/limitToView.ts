import { getViewBounds, type ViewBounds } from '../../lib/viewBounds';
import { MOST_FEATURES } from '../gisProject/arcgisFeatures';

interface CountedFeatures {
  unit: 'rows' | 'features';
  // null when the service gives no number
  total: number | null;
  countInside: (bounds: ViewBounds) => Promise<number | null>;
}

export interface ViewLimit {
  // null takes every feature
  bounds: ViewBounds | null;
  count: number | null;
  note: string;
}

export async function limitToView({ unit, total, countInside }: CountedFeatures): Promise<ViewLimit> {
  if (total === null || total <= MOST_FEATURES) return { bounds: null, count: total, note: '' };
  const bounds = getViewBounds();
  const count = await countInside(bounds);
  const limit = `It has ${total.toLocaleString()} ${unit}, and at most ${MOST_FEATURES.toLocaleString()} are drawn.`;
  if (count === 0) throw new Error(`${limit} None are inside the map view: move the map to the place you need and add it again.`);
  if (count !== null && count > MOST_FEATURES) {
    throw new Error(`${limit} The map view has ${count.toLocaleString()} of them: zoom in and add it again.`);
  }
  return { bounds, count, note: `. Only the ${unit} inside the map view were added, the dataset has ${total.toLocaleString()}.` };
}
