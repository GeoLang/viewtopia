import { BoundingSphere, IonAssetElementService, type Matrix4 } from 'cesium';
import { getActiveCesiumViewer } from '../../viewer/registry';
import type { ElementRow } from './elementService';

const FLY_SECONDS = 1;

export function boundingSphereOf(rows: ElementRow[]): BoundingSphere {
  const spheres = rows.flatMap((row) => IonAssetElementService.getBoundingSphere(row) ?? []);
  return BoundingSphere.fromBoundingSpheres(spheres);
}

export function flyToElements(rows: ElementRow[], modelMatrix?: Matrix4): void {
  const sphere = boundingSphereOf(rows);
  if (modelMatrix) BoundingSphere.transform(sphere, modelMatrix, sphere);
  getActiveCesiumViewer()?.camera.flyToBoundingSphere(sphere, { duration: FLY_SECONDS });
}
