import { SIMPLESTYLE_KEYS } from '../features/symbology/symbology';

export type ColumnKind = 'number' | 'category';

export function columnKinds(collection: GeoJSON.FeatureCollection): Map<string, ColumnKind> {
  const kinds = new Map<string, ColumnKind>();
  for (const feature of collection.features) {
    for (const [name, value] of Object.entries(feature.properties ?? {})) {
      if (value === null || typeof value === 'object' || SIMPLESTYLE_KEYS.includes(name)) continue;
      if (typeof value !== 'number') kinds.set(name, 'category');
      else if (!kinds.has(name)) kinds.set(name, 'number');
    }
  }
  return kinds;
}
