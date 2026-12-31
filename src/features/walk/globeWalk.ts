import { Cartesian3, Cartographic, Cesium3DTileset, Ellipsoid, Matrix4, Ray, Transforms } from 'cesium';
import type { Cartesian2, Viewer } from 'cesium';
import { create } from 'zustand';
import { useAppStore } from '../../store/app';
import { overrideGroundSettings, restoreGroundSettings } from '../../viewer/groundSettings';
import {
  EYE_HEIGHT_METRES,
  WALK_METRES_PER_SECOND,
  WALK_NEAR_METRES,
  eastNorthStep,
  readCameraSettings,
  restoreCameraSettings,
  surfaceTiltFromUp,
  type CameraSettings,
  type WalkTick,
} from '../../viewer/walkControls';

interface Walk {
  viewer: Viewer;
  settingsBefore: CameraSettings;
  secondsStanding: number;
  isBelowGround: boolean;
  viewBefore: { destination: Cartesian3; orientation: { direction: Cartesian3; up: Cartesian3 } };
}

interface GlobeWalkState {
  walk: Walk | null;
  notice: string | null;
}

export const GLOBE_WALK_OFF: GlobeWalkState = { walk: null, notice: null };

export const useGlobeWalkStore = create<GlobeWalkState>(() => GLOBE_WALK_OFF);

function beginWalk(viewer: Viewer): Walk {
  const { scene, camera } = viewer;
  const controller = scene.screenSpaceCameraController;
  const walk: Walk = {
    viewer,
    settingsBefore: readCameraSettings(viewer),
    secondsStanding: 0,
    isBelowGround: false,
    viewBefore: {
      destination: Cartesian3.clone(camera.positionWC),
      orientation: {
        direction: Cartesian3.clone(camera.directionWC),
        up: Cartesian3.clone(camera.upWC),
      },
    },
  };
  camera.frustum.near = WALK_NEAR_METRES;
  scene.logarithmicDepthBuffer = true;
  overrideGroundSettings(viewer, 'walk', {
    // cesium draws models over the hills in front of them while this is false
    depthTestAgainstTerrain: true,
    enableCollisionDetection: false,
  });
  controller.enableRotate = false;
  controller.enableZoom = false;
  controller.enableTilt = false;
  controller.enableLook = false;
  return walk;
}

export function endWalk(): void {
  const { walk } = useGlobeWalkStore.getState();
  if (walk && !walk.viewer.isDestroyed()) {
    restoreCameraSettings(walk.viewer, walk.settingsBefore);
    restoreGroundSettings(walk.viewer, 'walk');
    walk.viewer.camera.setView(walk.viewBefore);
  }
  useGlobeWalkStore.setState(GLOBE_WALK_OFF);
}

export function stopWalking(): void {
  endWalk();
  const { activePanel, setActivePanel } = useAppStore.getState();
  if (activePanel === 'walk') setActivePanel(null);
}

// cesium's drillPickFromRay draws the scene once per hit
const HITS_PER_CAST = 3;

function floorHeightBelow({ scene }: Viewer, eye: Cartographic): number | undefined {
  const origin = Cartographic.toCartesian(eye);
  const down = Cartesian3.negate(Ellipsoid.default.geodeticSurfaceNormal(origin), new Cartesian3());
  const floor = scene
    .drillPickFromRay(new Ray(origin, down), HITS_PER_CAST)
    .find((hit) => hit.object?.primitive instanceof Cesium3DTileset)?.position;
  return floor && Cartographic.fromCartesian(floor).height;
}

function terrainHeightAt({ scene }: Viewer, place: Cartographic): number | undefined {
  return scene.globe.show ? scene.globe.getHeight(place) : undefined;
}

function heightToStandOn(walk: Walk, eye: Cartographic): number | undefined {
  const terrainHeight = terrainHeightAt(walk.viewer, eye);
  const floorHeight = floorHeightBelow(walk.viewer, eye);
  walk.isBelowGround &&= terrainHeight !== undefined && terrainHeight > eye.height;
  if (walk.isBelowGround) return floorHeight;
  const heights = [terrainHeight, floorHeight].filter((height) => height !== undefined);
  return heights.length === 0 ? undefined : Math.max(...heights);
}

const STEEPEST_GROUND_RADIANS = (50 * Math.PI) / 180;

function clickedGround(viewer: Viewer, windowPosition: Cartesian2): Cartesian3 | string {
  const { scene, camera } = viewer;
  if (scene.pick(windowPosition)?.primitive instanceof Cesium3DTileset) {
    const point = scene.pickPosition(windowPosition);
    const tilt = point && surfaceTiltFromUp(viewer, windowPosition, point);
    if (tilt === undefined || tilt > STEEPEST_GROUND_RADIANS) {
      return 'That is a wall or an edge. Click the ground, a floor or a roof.';
    }
    return point;
  }
  const ray = camera.getPickRay(windowPosition);
  return (ray && scene.globe.pick(ray, scene)) ?? 'There is no ground at that place.';
}

export function standOnGround(viewer: Viewer, windowPosition: Cartesian2): void {
  const ground = clickedGround(viewer, windowPosition);
  if (typeof ground === 'string') {
    useGlobeWalkStore.setState({ notice: ground });
    return;
  }
  const walk = useGlobeWalkStore.getState().walk ?? beginWalk(viewer);
  const standingPlace = Cartographic.fromCartesian(ground);
  const { longitude, latitude, height } = standingPlace;
  const terrainHeight = terrainHeightAt(viewer, standingPlace);
  walk.isBelowGround = terrainHeight !== undefined && terrainHeight > height + EYE_HEIGHT_METRES;
  viewer.camera.setView({
    destination: Cartesian3.fromRadians(longitude, latitude, height + EYE_HEIGHT_METRES),
    orientation: { heading: viewer.camera.heading, pitch: 0, roll: 0 },
  });
  useGlobeWalkStore.setState({ walk, notice: null });
}

const RUN_METRES_PER_SECOND = 6;
const STANDING_CHECK_SECONDS = 0.5;
const SMALLEST_HEIGHT_CHANGE_METRES = 0.01;

export function walkOnGround({ pressedKeys, shiftPressed, seconds }: WalkTick): void {
  const { walk } = useGlobeWalkStore.getState();
  if (!walk) return;
  const { camera } = walk.viewer;
  const { heading, pitch } = camera;
  const metres = (shiftPressed ? RUN_METRES_PER_SECOND : WALK_METRES_PER_SECOND) * seconds;
  const step = eastNorthStep(pressedKeys, heading, metres);
  const standing = Cartesian3.equals(step, Cartesian3.ZERO);
  walk.secondsStanding = standing ? walk.secondsStanding + seconds : 0;
  if (standing && walk.secondsStanding < STANDING_CHECK_SECONDS) return;
  walk.secondsStanding = 0;
  const moved = Cartographic.fromCartesian(
    Matrix4.multiplyByPoint(Transforms.eastNorthUpToFixedFrame(camera.positionWC), step, new Cartesian3()),
  );
  const groundHeight = heightToStandOn(walk, moved);
  if (groundHeight === undefined) return;
  const eyeHeight = groundHeight + EYE_HEIGHT_METRES;
  if (standing && Math.abs(eyeHeight - moved.height) < SMALLEST_HEIGHT_CHANGE_METRES) return;
  camera.setView({
    destination: Cartesian3.fromRadians(moved.longitude, moved.latitude, eyeHeight),
    orientation: { heading, pitch, roll: 0 },
  });
}
