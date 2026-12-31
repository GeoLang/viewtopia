import {
  Cartesian2,
  Cartesian3,
  Ellipsoid,
  KeyboardEventModifier,
  Math as CesiumMath,
  ScreenSpaceEventType,
} from 'cesium';
import type { Camera, Ray, ScreenSpaceEventHandler, Viewer } from 'cesium';
import { editingText } from '../components/UndoRedo';

export interface RayPick {
  object: { primitive: unknown } | undefined;
  position: Cartesian3 | undefined;
}

declare module 'cesium' {
  interface Scene {
    // Scene.drillPickFromRay is marked @private in cesium 1.147 and missing from its typings
    drillPickFromRay(ray: Ray, limit?: number, objectsToExclude?: object[], width?: number): RayPick[];
  }
}

export const EYE_HEIGHT_METRES = 1.6;
export const WALK_METRES_PER_SECOND = 2;
export const WALK_NEAR_METRES = 0.1;

const WALK_KEYS: Record<string, { forward: number; right: number }> = {
  KeyW: { forward: 1, right: 0 },
  ArrowUp: { forward: 1, right: 0 },
  KeyS: { forward: -1, right: 0 },
  ArrowDown: { forward: -1, right: 0 },
  KeyD: { forward: 0, right: 1 },
  ArrowRight: { forward: 0, right: 1 },
  KeyA: { forward: 0, right: -1 },
  ArrowLeft: { forward: 0, right: -1 },
};

export function readCameraSettings({ scene, camera }: Viewer) {
  const controller = scene.screenSpaceCameraController;
  return {
    near: camera.frustum.near,
    logarithmicDepthBuffer: scene.logarithmicDepthBuffer,
    depthTestAgainstTerrain: scene.globe.depthTestAgainstTerrain,
    enableCollisionDetection: controller.enableCollisionDetection,
    minimumZoomDistance: controller.minimumZoomDistance,
    inertiaSpin: controller.inertiaSpin,
    inertiaZoom: controller.inertiaZoom,
    enableRotate: controller.enableRotate,
    enableZoom: controller.enableZoom,
    enableTilt: controller.enableTilt,
    enableLook: controller.enableLook,
  };
}

export type CameraSettings = ReturnType<typeof readCameraSettings>;

export function restoreCameraSettings({ scene, camera }: Viewer, settings: CameraSettings): void {
  const controller = scene.screenSpaceCameraController;
  camera.frustum.near = settings.near;
  scene.logarithmicDepthBuffer = settings.logarithmicDepthBuffer;
  scene.globe.depthTestAgainstTerrain = settings.depthTestAgainstTerrain;
  controller.enableCollisionDetection = settings.enableCollisionDetection;
  controller.minimumZoomDistance = settings.minimumZoomDistance;
  controller.inertiaSpin = settings.inertiaSpin;
  controller.inertiaZoom = settings.inertiaZoom;
  controller.enableRotate = settings.enableRotate;
  controller.enableZoom = settings.enableZoom;
  controller.enableTilt = settings.enableTilt;
  controller.enableLook = settings.enableLook;
}

export function eastNorthStep(pressedKeys: ReadonlySet<string>, heading: number, metres: number): Cartesian3 {
  let forward = 0;
  let right = 0;
  for (const key of pressedKeys) {
    forward += WALK_KEYS[key].forward;
    right += WALK_KEYS[key].right;
  }
  const length = Math.hypot(forward, right);
  if (length === 0) return new Cartesian3();
  const metresPerKey = metres / length;
  return new Cartesian3(
    metresPerKey * (forward * Math.sin(heading) + right * Math.cos(heading)),
    metresPerKey * (forward * Math.cos(heading) - right * Math.sin(heading)),
    0,
  );
}

const LOOK_RADIANS_PER_PIXEL = 0.003;
const STEEPEST_LOOK_RADIANS = 1.5;

function lookBy(camera: Camera, rightPixels: number, downPixels: number): void {
  camera.setView({
    orientation: {
      heading: camera.heading + rightPixels * LOOK_RADIANS_PER_PIXEL,
      pitch: CesiumMath.clamp(
        camera.pitch - downPixels * LOOK_RADIANS_PER_PIXEL,
        -STEEPEST_LOOK_RADIANS,
        STEEPEST_LOOK_RADIANS,
      ),
      roll: 0,
    },
  });
}

const SLOPE_SAMPLE_PIXELS = 2;

export function surfaceTiltFromUp(
  { scene, camera }: Viewer,
  windowPosition: Cartesian2,
  point: Cartesian3,
): number | undefined {
  const besideRight = scene.pickPosition(
    new Cartesian2(windowPosition.x + SLOPE_SAMPLE_PIXELS, windowPosition.y),
  );
  const besideBelow = scene.pickPosition(
    new Cartesian2(windowPosition.x, windowPosition.y + SLOPE_SAMPLE_PIXELS),
  );
  if (!besideRight || !besideBelow) return undefined;
  const normal = Cartesian3.cross(
    Cartesian3.subtract(besideRight, point, new Cartesian3()),
    Cartesian3.subtract(besideBelow, point, new Cartesian3()),
    new Cartesian3(),
  );
  if (Cartesian3.equals(normal, Cartesian3.ZERO)) return undefined;
  const towardCamera = Cartesian3.subtract(camera.positionWC, point, new Cartesian3());
  if (Cartesian3.dot(normal, towardCamera) < 0) Cartesian3.negate(normal, normal);
  return Cartesian3.angleBetween(normal, Ellipsoid.default.geodeticSurfaceNormal(point, new Cartesian3()));
}

export interface WalkTick {
  pressedKeys: ReadonlySet<string>;
  shiftPressed: boolean;
  seconds: number;
}

const MILLISECONDS_PER_SECOND = 1000;
// stalled frames otherwise move the camera one long step through a wall
const LONGEST_WALK_STEP_SECONDS = 0.1;

export function bindWalkInput({
  viewer,
  handler,
  onWalkTick,
  onClick,
}: {
  viewer: Viewer;
  handler: ScreenSpaceEventHandler;
  onWalkTick: (tick: WalkTick) => void;
  onClick: (windowPosition: Cartesian2) => void;
}): () => void {
  const pressedKeys = new Set<string>();
  let shiftPressed = false;
  let looking = false;
  let lastTick = performance.now();

  const onTick = () => {
    const now = performance.now();
    const seconds = Math.min((now - lastTick) / MILLISECONDS_PER_SECOND, LONGEST_WALK_STEP_SECONDS);
    lastTick = now;
    onWalkTick({ pressedKeys, shiftPressed, seconds });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    shiftPressed = event.shiftKey;
    if (!(event.code in WALK_KEYS) || event.ctrlKey || event.metaKey || event.altKey) return;
    if (editingText(event.target)) return;
    // toolShortcuts binds the a key to the area measure on window's bubble phase
    event.stopPropagation();
    pressedKeys.add(event.code);
  };
  const onKeyUp = (event: KeyboardEvent) => {
    shiftPressed = event.shiftKey;
    pressedKeys.delete(event.code);
  };
  // browsers send no keyup to a window that lost focus
  const onBlur = () => {
    pressedKeys.clear();
    shiftPressed = false;
  };

  // ScreenSpaceEventHandler skips an action bound without a modifier while shift is down
  for (const modifier of [undefined, KeyboardEventModifier.SHIFT]) {
    handler.setInputAction(
      () => {
        looking = true;
      },
      ScreenSpaceEventType.LEFT_DOWN,
      modifier,
    );
    handler.setInputAction(
      () => {
        looking = false;
      },
      ScreenSpaceEventType.LEFT_UP,
      modifier,
    );
    handler.setInputAction(
      ({ startPosition, endPosition }: ScreenSpaceEventHandler.MotionEvent) => {
        if (looking) lookBy(viewer.camera, endPosition.x - startPosition.x, endPosition.y - startPosition.y);
      },
      ScreenSpaceEventType.MOUSE_MOVE,
      modifier,
    );
    handler.setInputAction(
      ({ position }: ScreenSpaceEventHandler.PositionedEvent) => onClick(position),
      ScreenSpaceEventType.LEFT_CLICK,
      modifier,
    );
  }

  viewer.clock.onTick.addEventListener(onTick);
  window.addEventListener('keydown', onKeyDown, { capture: true });
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  return () => {
    if (!viewer.isDestroyed()) viewer.clock.onTick.removeEventListener(onTick);
    window.removeEventListener('keydown', onKeyDown, { capture: true });
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
  };
}
