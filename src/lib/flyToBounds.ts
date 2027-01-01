import type { LayerBounds } from '../hooks/agentLayerBounds';
import { useSpaceTimeStore } from '../features/spacetime/store';
import { isViewHeld } from './heldView';
import { getViewBounds } from './viewBounds';

const CLOSEST_ZOOM = 18;

export function flyToBounds([west, south, east, north]: LayerBounds): void {
  if (isViewHeld()) return;
  // most screens are wider than high
  const span = Math.max(east - west, (north - south) * 2);
  const zoom = Math.min(Math.log2(360 / span), CLOSEST_ZOOM);
  useSpaceTimeStore.getState().flyTo((west + east) / 2, (south + north) / 2, zoom);
}

export const SMALLEST_VISIBLE_SHARE_OF_VIEW = 0.1;

export function flyToBoundsOutsideView(bounds: LayerBounds): void {
  const [west, south, east, north] = bounds;
  const view = getViewBounds();
  const isInView = west < view.east && east > view.west && south < view.north && north > view.south;
  const isLargeEnough = east - west > (view.east - view.west) * SMALLEST_VISIBLE_SHARE_OF_VIEW;
  if (!isInView || !isLargeEnough) flyToBounds(bounds);
}
