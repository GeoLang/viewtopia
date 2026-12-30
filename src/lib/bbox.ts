import { getViewBounds } from './viewBounds';

export type Bbox = [west: number, south: number, east: number, north: number];

export function currentBbox(): Bbox {
  const { west, south, east, north } = getViewBounds();
  return [west, south, east, north];
}
