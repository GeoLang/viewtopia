import { BoundingSphere, IonAssetElementService } from 'cesium';
import { getActiveCesiumViewer } from '../../viewer/registry';
import type { ElementRow } from './elementService';

const FLY_SECONDS = 1;

export function boundingSphereOf(rows: ElementRow[]): BoundingSphere {
  const spheres = rows.flatMap((row) => IonAssetElementService.getBoundingSphere(row) ?? []);
  return BoundingSphere.fromBoundingSpheres(spheres);
}

export function flyToElements(rows: ElementRow[]): void {
  getActiveCesiumViewer()?.camera.flyToBoundingSphere(boundingSphereOf(rows), { duration: FLY_SECONDS });
}
