import type { LayerBounds } from '../hooks/agentLayerBounds';
import { useSpaceTimeStore } from '../features/spacetime/store';

const CLOSEST_ZOOM = 18;

export function flyToBounds([west, south, east, north]: LayerBounds): void {
  // most screens are wider than high
  const span = Math.max(east - west, (north - south) * 2);
  const zoom = Math.min(Math.log2(360 / span), CLOSEST_ZOOM);
  useSpaceTimeStore.getState().flyTo((west + east) / 2, (south + north) / 2, zoom);
}
