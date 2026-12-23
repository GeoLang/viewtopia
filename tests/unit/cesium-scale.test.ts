import { describe, expect, it } from 'vitest';
import {
  Camera,
  Cartesian3,
  Cartographic,
  Ellipsoid,
  EllipsoidGeodesic,
  GeographicProjection,
  Math as CesiumMath,
  type PerspectiveFrustum,
  type Scene,
  SceneMode,
} from 'cesium';
import { cesiumMetersPerCssPixel } from '../../src/hooks/cameraSync';

const CANVAS = { clientWidth: 1200, clientHeight: 800 };
const BAR_PIXELS = 100;

function sceneAt(view: { latitude: number; height: number; pitch?: number }, devicePixelRatio = 1, groundHeight?: number): Scene {
  const ellipsoid = Ellipsoid.WGS84;
  const scene = {
    canvas: CANVAS,
    drawingBufferWidth: CANVAS.clientWidth * devicePixelRatio,
    drawingBufferHeight: CANVAS.clientHeight * devicePixelRatio,
    mapProjection: new GeographicProjection(ellipsoid),
    ellipsoid,
    mode: SceneMode.SCENE3D,
    globe: {
      ellipsoid,
      pick: () =>
        groundHeight === undefined
          ? undefined
          : Cartesian3.fromDegrees(-79.38, view.latitude, groundHeight),
    },
  } as unknown as Scene & { camera: Camera };
  const camera = new Camera(scene);
  (camera.frustum as PerspectiveFrustum).aspectRatio = CANVAS.clientWidth / CANVAS.clientHeight;
  camera.setView({
    destination: Cartesian3.fromDegrees(-79.38, view.latitude, view.height),
    orientation: { heading: 0, pitch: CesiumMath.toRadians(view.pitch ?? -90), roll: 0 },
  });
  scene.camera = camera;
  return scene;
}

function groundMetersAcross({ camera }: Scene, pixels: number): number {
  const groundAt = (x: number) =>
    Cartographic.fromCartesian(
      camera.pickEllipsoid({ x, y: CANVAS.clientHeight / 2 } as never) as Cartesian3,
    );
  const middle = CANVAS.clientWidth / 2;
  return new EllipsoidGeodesic(groundAt(middle - pixels / 2), groundAt(middle + pixels / 2)).surfaceDistance;
}

describe('cesiumMetersPerCssPixel', () => {
  it('is the width of a 60 degree view over the canvas width', () => {
    const viewWidth = 2 * 1000 * Math.tan(Math.PI / 6);
    expect(cesiumMetersPerCssPixel(sceneAt({ latitude: 0, height: 1000 }))).toBeCloseTo(
      viewWidth / CANVAS.clientWidth,
      6,
    );
  });

  it.each([
    { latitude: 0, height: 2000 },
    { latitude: 43.65, height: 2000 },
    { latitude: 70, height: 2000 },
    { latitude: 43.65, height: 200_000 },
    { latitude: 43.65, height: 2000, pitch: -40 },
  ])('matches the geodesic distance under a bar at $latitude, $height m, pitch $pitch', (view) => {
    const scene = sceneAt(view);
    const measured = groundMetersAcross(scene, BAR_PIXELS);
    expect((cesiumMetersPerCssPixel(scene) * BAR_PIXELS) / measured).toBeCloseTo(1, 2);
  });

  it('is per css pixel on a screen with two device pixels to each', () => {
    const view = { latitude: 43.65, height: 2000 };
    expect(cesiumMetersPerCssPixel(sceneAt(view, 2))).toBe(cesiumMetersPerCssPixel(sceneAt(view)));
  });

  it('measures to the terrain, not to the ellipsoid under it', () => {
    const onEllipsoid = cesiumMetersPerCssPixel(sceneAt({ latitude: 39.74, height: 2600 }));
    const onTerrain = cesiumMetersPerCssPixel(sceneAt({ latitude: 39.74, height: 2600 }, 1, 1600));
    expect(onTerrain / onEllipsoid).toBeCloseTo(1000 / 2600, 3);
  });

  it('raises when the middle of the view is sky', () => {
    expect(() => cesiumMetersPerCssPixel(sceneAt({ latitude: 0, height: 1000, pitch: 20 }))).toThrow(
      'not on the ground',
    );
  });
});
