import { ArcGISTiledElevationTerrainProvider, Cartesian3, Math as CesiumMath } from 'cesium';
import { showCesiumGlobe } from '../../viewer/showCesiumGlobe';
import type { SceneView } from './gisProject';

export async function openScene({ camera, terrainUrl }: SceneView): Promise<void> {
  const globe = await showCesiumGlobe();
  // the buildings of a scene have heights above sea level, as its terrain does, and float above a flat globe
  if (terrainUrl) globe.terrainProvider = await ArcGISTiledElevationTerrainProvider.fromUrl(terrainUrl);
  if (!camera) return;
  globe.camera.setView({
    destination: Cartesian3.fromDegrees(camera.longitude, camera.latitude, camera.height),
    orientation: { heading: CesiumMath.toRadians(camera.heading), pitch: CesiumMath.toRadians(camera.pitch), roll: 0 },
  });
}
