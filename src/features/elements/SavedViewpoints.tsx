import { NavLink, ScrollArea, Text } from '@mantine/core';
import { Cartesian3, Matrix4, PerspectiveFrustum, type Cesium3DTileset, type Viewer } from 'cesium';
import { getActiveCesiumViewer } from '../../viewer/registry';
import { leavePlanView } from '../bim/planView';
import type { BcfVector } from '../coordination/api';
import { setCamera } from '../coordination/viewpoint';
import type { SavedViewpoint } from './elementService';

function openViewpoint(viewer: Viewer, tileset: Cesium3DTileset, viewpoint: SavedViewpoint): void {
  leavePlanView(viewer);
  if (viewpoint.kind === 'perspective') {
    setCamera(viewer, tileset, viewpoint);
    return;
  }
  // revit exports the view height of an orthographic view as 1, and its position can be inside the model
  const { center, radius } = tileset.boundingSphere;
  const { frustum } = viewer.camera;
  if (!(frustum instanceof PerspectiveFrustum) || frustum.fovy === undefined || frustum.aspectRatio === undefined) {
    throw new Error('The camera has no view angle, so the model cannot be fitted into the view.');
  }
  const halfHeight = frustum.fovy / 2;
  const halfWidth = Math.atan(Math.tan(halfHeight) * frustum.aspectRatio);
  const distance = radius / Math.sin(Math.min(halfHeight, halfWidth));
  const toModel = Matrix4.inverse(tileset.root.computedTransform, new Matrix4());
  const target = Matrix4.multiplyByPoint(toModel, center, new Cartesian3());
  const direction = Cartesian3.fromArray(viewpoint.cameraDirection);
  const position = Cartesian3.subtract(
    target,
    Cartesian3.multiplyByScalar(direction, distance, new Cartesian3()),
    new Cartesian3(),
  );
  const cameraViewPoint: BcfVector = [position.x, position.y, position.z];
  setCamera(viewer, tileset, { ...viewpoint, cameraViewPoint });
}

export function SavedViewpoints({
  viewpoints,
  tileset,
}: {
  viewpoints: SavedViewpoint[];
  tileset: Cesium3DTileset | undefined;
}) {
  return (
    <>
      <Text size="xs" c="dimmed">
        Views saved in the Navisworks file. An orthographic view shows the whole model from its direction.
      </Text>
      <ScrollArea.Autosize mah={280}>
        {viewpoints.map((viewpoint, index) => (
          <NavLink
            key={index}
            component="button"
            label={viewpoint.name}
            disabled={tileset === undefined}
            onClick={() => {
              const viewer = getActiveCesiumViewer();
              if (viewer && tileset) openViewpoint(viewer, tileset, viewpoint);
            }}
          />
        ))}
      </ScrollArea.Autosize>
    </>
  );
}
