import { useEffect, useSyncExternalStore } from 'react';
import {
  Cartesian2,
  Cartesian3,
  Color,
  Material,
  Matrix4,
  PointPrimitiveCollection,
  PolylineCollection,
  SceneTransforms,
  type Cesium3DTileset,
  type Viewer,
} from 'cesium';
import { useTiles3dLayerStore } from '../../store/tiles3dLayers';
import { getActiveCesiumViewer } from '../../viewer/registry';
import {
  BOX_FACES,
  boxEdges,
  boxFaceCentre,
  boxMovedBy,
  boxWithMovedFace,
  outwardNormal,
  type BoxDirections,
  type BoxFace,
  type ClippingBox,
} from './clippingBox';
import {
  clippingBoxDirections,
  clippingBoxHasHandles,
  readClippingBox,
  sectionFrame,
  setClippingBox,
  subscribeTilesetSections,
  tilesetSectionChangeCount,
} from './tilesetSection';

const EDGE_COLOR = Color.fromCssColorString('#ffd43b');
const FACE_HANDLE_COLOR = Color.fromCssColorString('#ff922b');
const MOVE_HANDLE_COLOR = Color.fromCssColorString('#4dabf7');
const EDGE_WIDTH_PIXELS = 2;
const HANDLE_PIXELS = 16;
const GRAB_DISTANCE_PIXELS = 16;

interface BoxHandle {
  face: BoxFace | null;
  position: Cartesian3;
}

function boxHandles(box: ClippingBox, directions: BoxDirections): BoxHandle[] {
  return [
    { face: null, position: Cartesian3.fromArray(box.centre) },
    ...BOX_FACES.map((face) => ({ face, position: boxFaceCentre(box, directions, face) })),
  ];
}

function useClippingBoxDrawing({
  tileset,
  box,
  hasHandles,
}: {
  tileset: Cesium3DTileset;
  box: ClippingBox;
  hasHandles: boolean;
}): void {
  useEffect(() => {
    const viewer = getActiveCesiumViewer();
    if (!viewer) return;
    const { primitives } = viewer.scene;
    const modelMatrix = sectionFrame(tileset);
    const directions = clippingBoxDirections(tileset, box);
    const edges = new PolylineCollection({ modelMatrix });
    for (const positions of boxEdges(box, directions)) {
      edges.add({
        positions,
        width: EDGE_WIDTH_PIXELS,
        material: Material.fromType('Color', { color: EDGE_COLOR }),
      });
    }
    primitives.add(edges);
    const handles = new PointPrimitiveCollection({ modelMatrix });
    for (const { face, position } of hasHandles ? boxHandles(box, directions) : []) {
      handles.add({
        position,
        pixelSize: HANDLE_PIXELS,
        color: face ? FACE_HANDLE_COLOR : MOVE_HANDLE_COLOR,
        outlineColor: Color.WHITE,
        outlineWidth: 2,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      });
    }
    primitives.add(handles);
    viewer.scene.requestRender();
    return () => {
      // a renderer switch destroys the viewer and every primitive in it
      if (viewer.isDestroyed()) return;
      primitives.remove(edges);
      primitives.remove(handles);
      viewer.scene.requestRender();
    };
  }, [tileset, box, hasHandles]);
}

interface FrameRay {
  origin: Cartesian3;
  direction: Cartesian3;
}

function rayInFrame(viewer: Viewer, toFrame: Matrix4, position: Cartesian2): FrameRay | null {
  const ray = viewer.camera.getPickRay(position);
  if (!ray) return null;
  const direction = Matrix4.multiplyByPointAsVector(toFrame, ray.direction, new Cartesian3());
  return {
    origin: Matrix4.multiplyByPoint(toFrame, ray.origin, new Cartesian3()),
    direction: Cartesian3.normalize(direction, direction),
  };
}

// below this a pointer move of one pixel moves the handle many metres
const SMALLEST_SQUARED_SINE = 0.001;

function metresAlongLine(ray: FrameRay, start: Cartesian3, direction: Cartesian3): number | null {
  const cosine = Cartesian3.dot(direction, ray.direction);
  const squaredSine = 1 - cosine * cosine;
  if (squaredSine < SMALLEST_SQUARED_SINE) return null;
  const fromOrigin = Cartesian3.subtract(start, ray.origin, new Cartesian3());
  const alongLine = Cartesian3.dot(fromOrigin, direction);
  const alongRay = Cartesian3.dot(fromOrigin, ray.direction);
  const pastOrigin = (alongRay - cosine * alongLine) / squaredSine;
  if (pastOrigin <= 0) return null;
  return (cosine * alongRay - alongLine) / squaredSine;
}

function pointInPlane(ray: FrameRay, start: Cartesian3, normal: Cartesian3): Cartesian3 | null {
  const towardsPlane = Cartesian3.dot(ray.direction, normal);
  if (towardsPlane * towardsPlane < SMALLEST_SQUARED_SINE) return null;
  const distance =
    Cartesian3.dot(Cartesian3.subtract(start, ray.origin, new Cartesian3()), normal) / towardsPlane;
  if (distance <= 0) return null;
  return Cartesian3.add(
    ray.origin,
    Cartesian3.multiplyByScalar(ray.direction, distance, new Cartesian3()),
    new Cartesian3(),
  );
}

const STEEP_VIEW_SINE = 0.5;

function movePlaneNormal(view: Cartesian3, up: Cartesian3): Cartesian3 {
  const downward = Cartesian3.dot(view, up);
  if (Math.abs(downward) > STEEP_VIEW_SINE) return up;
  const level = Cartesian3.subtract(
    view,
    Cartesian3.multiplyByScalar(up, downward, new Cartesian3()),
    new Cartesian3(),
  );
  return Cartesian3.normalize(level, level);
}

type BoxAtRay = (ray: FrameRay) => ClippingBox | null;

function dragOf(handle: BoxHandle, startRay: FrameRay, box: ClippingBox, directions: BoxDirections): BoxAtRay | null {
  const { face, position } = handle;
  if (face) {
    const outward = outwardNormal(directions, face);
    const grabbedAt = metresAlongLine(startRay, position, outward);
    if (grabbedAt === null) return null;
    return (ray) => {
      const metres = metresAlongLine(ray, position, outward);
      return metres === null ? null : boxWithMovedFace(box, directions, { face, metres: metres - grabbedAt });
    };
  }
  const normal = movePlaneNormal(startRay.direction, directions[2]);
  const grabbedAt = pointInPlane(startRay, position, normal);
  if (!grabbedAt) return null;
  return (ray) => {
    const point = pointInPlane(ray, position, normal);
    return point && boxMovedBy(box, Cartesian3.subtract(point, grabbedAt, new Cartesian3()));
  };
}

function handleAt(viewer: Viewer, tileset: Cesium3DTileset, pointer: Cartesian2): BoxHandle | null {
  const box = readClippingBox(tileset);
  if (!box) return null;
  const frame = sectionFrame(tileset);
  let nearest: BoxHandle | null = null;
  let nearestPixels = GRAB_DISTANCE_PIXELS;
  for (const handle of boxHandles(box, clippingBoxDirections(tileset, box))) {
    const onScreen = SceneTransforms.worldToWindowCoordinates(
      viewer.scene,
      Matrix4.multiplyByPoint(frame, handle.position, new Cartesian3()),
    );
    if (!onScreen) continue;
    const pixels = Cartesian2.distance(onScreen, pointer);
    if (pixels >= nearestPixels) continue;
    nearest = handle;
    nearestPixels = pixels;
  }
  return nearest;
}

const PRIMARY_BUTTON = 0;

function dragBoxHandles(viewer: Viewer, tileset: Cesium3DTileset): () => void {
  const { canvas } = viewer.scene;
  const { parentElement } = canvas;
  if (!parentElement) throw new Error('The globe canvas is not on the page.');
  const requestRender = () => viewer.scene.requestRender();
  let boxAtRay: BoxAtRay | null = null;
  let overHandle = false;

  const onCanvas = ({ clientX, clientY }: PointerEvent) => {
    const { left, top } = canvas.getBoundingClientRect();
    return new Cartesian2(clientX - left, clientY - top);
  };
  const pointerRay = (event: PointerEvent) =>
    rayInFrame(viewer, Matrix4.inverse(sectionFrame(tileset), new Matrix4()), onCanvas(event));

  const onPointerDown = (event: PointerEvent) => {
    if (event.target !== canvas || event.button !== PRIMARY_BUTTON) return;
    const box = readClippingBox(tileset);
    const handle = handleAt(viewer, tileset, onCanvas(event));
    const ray = pointerRay(event);
    if (!box || !handle || !ray) return;
    boxAtRay = dragOf(handle, ray, box, clippingBoxDirections(tileset, box));
    if (!boxAtRay) return;
    event.stopPropagation();
    canvas.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!boxAtRay) {
      const isOver = event.target === canvas && handleAt(viewer, tileset, onCanvas(event)) !== null;
      if (isOver !== overHandle) canvas.style.cursor = isOver ? 'grab' : '';
      overHandle = isOver;
      return;
    }
    event.stopPropagation();
    const ray = pointerRay(event);
    const box = ray && boxAtRay(ray);
    if (box) setClippingBox(tileset, box, requestRender);
  };

  const onPointerEnd = (event: PointerEvent) => {
    if (!boxAtRay) return;
    boxAtRay = null;
    event.stopPropagation();
  };

  // cesium turns the camera and selects from pointer events on the canvas, and capture on its parent runs first
  const listening = new AbortController();
  const options = { capture: true, signal: listening.signal };
  parentElement.addEventListener('pointerdown', onPointerDown, options);
  parentElement.addEventListener('pointermove', onPointerMove, options);
  parentElement.addEventListener('pointerup', onPointerEnd, options);
  parentElement.addEventListener('pointercancel', onPointerEnd, options);
  return () => {
    listening.abort();
    if (overHandle && !viewer.isDestroyed()) canvas.style.cursor = '';
  };
}

function ClippingBoxOnGlobe({ tileset, box }: { tileset: Cesium3DTileset; box: ClippingBox }) {
  const hasHandles = clippingBoxHasHandles(tileset);
  useClippingBoxDrawing({ tileset, box, hasHandles });
  useEffect(() => {
    const viewer = getActiveCesiumViewer();
    if (!viewer || !hasHandles) return;
    return dragBoxHandles(viewer, tileset);
  }, [tileset, hasHandles]);
  return null;
}

export function ClippingBoxesOnGlobe() {
  useSyncExternalStore(subscribeTilesetSections, tilesetSectionChangeCount);
  const layers = useTiles3dLayerStore((state) => state.layers);
  const loaded = useTiles3dLayerStore((state) => state.loaded);
  return layers.map(({ id, visible }) => {
    const tileset = loaded[id];
    const box = tileset && readClippingBox(tileset);
    if (!visible || !box?.enabled) return null;
    return <ClippingBoxOnGlobe key={id} tileset={tileset} box={box} />;
  });
}
