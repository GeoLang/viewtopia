import { useEffect } from 'react';
import { Button, Group, Slider, Switch, Text } from '@mantine/core';
import { Cartesian2, Cartesian3, type Cesium3DTileset, type Viewer } from 'cesium';
import { getActiveCesiumViewer } from '../../viewer/registry';
import type { ClippingBox } from './clippingBox';
import {
  boxAroundLayer,
  boxAroundPoint,
  layerBoundingSphere,
  readClippingBox,
  setClippingBox,
  showClippingBoxHandles,
  tilesetsOfLayer,
} from './tilesetSection';

function requestRender(): void {
  getActiveCesiumViewer()?.scene.requestRender();
}

const VIEW_BOX_SHARE_OF_DISTANCE = 0.5;
const SAMPLE_SHARES = [0, 0.1, -0.1, 0.2, -0.2, 0.3, -0.3];

function layerPointNearMiddle({ scene }: Viewer, tileset: Cesium3DTileset): Cartesian3 | null {
  if (!scene.pickPositionSupported) return null;
  const { clientWidth, clientHeight } = scene.canvas;
  const drawn = tilesetsOfLayer(tileset);
  const samples = SAMPLE_SHARES.flatMap((right) => SAMPLE_SHARES.map((down) => ({ right, down }))).sort(
    (a, b) => Math.hypot(a.right, a.down) - Math.hypot(b.right, b.down),
  );
  for (const { right, down } of samples) {
    const position = new Cartesian2(clientWidth * (0.5 + right), clientHeight * (0.5 + down));
    if (!drawn.includes(scene.pick(position)?.primitive)) continue;
    const point = scene.pickPosition(position);
    if (point) return point;
  }
  return null;
}

function boxInView(tileset: Cesium3DTileset): ClippingBox | null {
  const viewer = getActiveCesiumViewer();
  const point = viewer && layerPointNearMiddle(viewer, tileset);
  if (!point) return null;
  const distance = Cartesian3.distance(viewer.camera.positionWC, point);
  return boxAroundPoint(tileset, point, distance * VIEW_BOX_SHARE_OF_DISTANCE);
}

const WHOLE_LAYER_VIEW_RADII = 1.5;

function wholeLayerIsInView(tileset: Cesium3DTileset): boolean {
  const viewer = getActiveCesiumViewer();
  if (!viewer) return true;
  const { center, radius } = layerBoundingSphere(tileset);
  return Cartesian3.distance(viewer.camera.positionWC, center) > radius * WHOLE_LAYER_VIEW_RADII;
}

function firstBox(tileset: Cesium3DTileset): ClippingBox {
  if (wholeLayerIsInView(tileset)) return boxAroundLayer(tileset);
  return boxInView(tileset) ?? boxAroundLayer(tileset);
}

export function ClippingBoxControls({ layerName, tileset }: { layerName: string; tileset: Cesium3DTileset }) {
  const box = readClippingBox(tileset);

  useEffect(() => {
    showClippingBoxHandles(tileset, requestRender);
    return () => showClippingBoxHandles(null, requestRender);
  }, [tileset]);

  return (
    <>
      <Switch
        size="xs"
        color="violet"
        checked={box?.enabled ?? false}
        onChange={(event) => {
          const enabled = event.currentTarget.checked;
          setClippingBox(tileset, box ? { ...box, enabled } : firstBox(tileset), requestRender);
        }}
        label="Clipping box"
      />
      {box?.enabled && (
        <>
          <Text size="xs" c="yellow" data-testid="clipping-box-note">
            The box is on: only the part of {layerName} inside it is drawn.
          </Text>
          <Text size="xs" c="dimmed">
            Drag an orange dot to move a face, and the blue dot to move the box.
          </Text>
          <Text size="xs" c="dimmed" data-testid="clipping-box-size">
            Size: {box.size.map((side) => side.toFixed(1)).join(' x ')} m
          </Text>
          <Text size="xs" c="dimmed">
            Turned by {box.turnDegrees} degrees
          </Text>
          <Slider
            size="xs"
            color="violet"
            min={-90}
            max={90}
            value={box.turnDegrees}
            onChange={(turnDegrees) => setClippingBox(tileset, { ...box, turnDegrees }, requestRender)}
            label={null}
            thumbLabel="Turn of the box"
          />
          <Group gap="xs" grow>
            <Button
              size="compact-xs"
              variant="light"
              color="gray"
              onClick={() => setClippingBox(tileset, boxAroundLayer(tileset), requestRender)}
            >
              Whole layer
            </Button>
            <Button
              size="compact-xs"
              variant="light"
              color="gray"
              onClick={() => {
                const inView = boxInView(tileset);
                if (inView) setClippingBox(tileset, inView, requestRender);
              }}
            >
              Middle of the view
            </Button>
          </Group>
        </>
      )}
    </>
  );
}
