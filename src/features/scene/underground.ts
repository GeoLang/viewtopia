import { Cartesian3, Math as CesiumMath, NearFarScalar, type Viewer } from 'cesium';
import { create } from 'zustand';
import { redrawGlobes } from '../../viewer/redrawGlobes';
import { overrideGroundSettings, restoreGroundSettings } from '../../viewer/groundSettings';

export type SeeThroughArea = 'everywhere' | 'near';

export interface UndergroundSettings {
  on: boolean;
  // 0 is solid ground, 1 is no ground
  transparency: number;
  area: SeeThroughArea;
  // from the camera, where the area is near it
  nearMetres: number;
}

export const UNDERGROUND_OFF: UndergroundSettings = {
  on: false,
  transparency: 0.7,
  area: 'everywhere',
  nearMetres: 300,
};

export const useUndergroundStore = create<UndergroundSettings>(() => UNDERGROUND_OFF);

const FADE_END = 1.5;

export function drawSeeThroughGround(viewer: Viewer, { transparency, area, nearMetres }: UndergroundSettings): void {
  const { translucency } = viewer.scene.globe;
  const opacity = 1 - transparency;
  translucency.enabled = true;
  translucency.frontFaceAlphaByDistance =
    area === 'near'
      ? new NearFarScalar(nearMetres, opacity, nearMetres * FADE_END, 1)
      : new NearFarScalar(0, opacity, 1, opacity);
  redrawGlobes();
}

export function openGround(viewer: Viewer): void {
  overrideGroundSettings(viewer, 'underground', {
    // cesium draws pipes over the ground while this is false, so they have no visible depth
    depthTestAgainstTerrain: true,
    enableCollisionDetection: false,
  });
}

const HEIGHT_AFTER_RETURN_METRES = 300;
const STRAIGHT_DOWN = -CesiumMath.PI_OVER_TWO;

export function returnToSurface({ camera, scene }: Viewer): void {
  const { longitude, latitude } = camera.positionCartographic;
  const groundHeight = scene.globe.getHeight(camera.positionCartographic);
  if (groundHeight === undefined) throw new Error('The ground above the camera is not loaded.');
  camera.flyTo({
    destination: Cartesian3.fromRadians(longitude, latitude, groundHeight + HEIGHT_AFTER_RETURN_METRES),
    orientation: { heading: camera.heading, pitch: STRAIGHT_DOWN, roll: 0 },
    duration: 1,
  });
}

export function closeGround(viewer: Viewer): void {
  viewer.scene.globe.translucency.enabled = false;
  restoreGroundSettings(viewer, 'underground');
  // walking and BIM mode move the camera below the ground themselves
  if (metresBelowGround(viewer) !== null && viewer.scene.screenSpaceCameraController.enableCollisionDetection) {
    returnToSurface(viewer);
  }
}

export function metresBelowGround({ camera, scene }: Viewer): number | null {
  if (!scene.cameraUnderground) return null;
  const groundHeight = scene.globe.getHeight(camera.positionCartographic);
  return groundHeight === undefined ? null : groundHeight - camera.positionCartographic.height;
}
