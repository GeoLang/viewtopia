import {
  Cartesian3,
  Cartographic,
  Ellipsoid,
  Matrix3,
  Matrix4,
  type Cesium3DTileset,
  type TerrainProvider,
  type Viewer,
} from 'cesium';
import { failureText } from '../../ifcPage/openIfcModels';
import { useLayerLoadErrorStore } from '../../store/layerLoadErrors';
import { groundHeights } from '../lineHeights/lineHeights';
import { moveTileset, rootBox } from '../scene/tilesetSection';

const PLACES_PER_SIDE = 9;

function placesUnder(tileset: Cesium3DTileset): Cartographic[] {
  const { center, halfAxes } = rootBox(tileset);
  return Array.from({ length: PLACES_PER_SIDE ** 2 }, (_, index) => {
    const acrossBox = [index % PLACES_PER_SIDE, Math.floor(index / PLACES_PER_SIDE)];
    const [x, y] = acrossBox.map((step) => (2 * step) / (PLACES_PER_SIDE - 1) - 1);
    const fromCenter = Matrix3.multiplyByVector(halfAxes, new Cartesian3(x, y, 0), new Cartesian3());
    return Cartographic.fromCartesian(Cartesian3.add(center, fromCenter, fromCenter));
  });
}

export async function lowestGroundUnder(terrain: TerrainProvider, tileset: Cesium3DTileset): Promise<number> {
  const heights = (await groundHeights(terrain, placesUnder(tileset))).filter((height) => height !== undefined);
  if (heights.length === 0) throw new Error('The terrain has no height at the place of this scan.');
  return Math.min(...heights);
}

export function raisedBy(height: number, tileset: Cesium3DTileset): Matrix4 {
  // the scan reader puts the lowest hundredth of the heights at height 0 of this transform
  const ground = Matrix4.getTranslation(tileset.root.transform, new Cartesian3());
  const up = Ellipsoid.WGS84.geodeticSurfaceNormal(ground);
  return Matrix4.fromTranslation(Cartesian3.multiplyByScalar(up, height, up));
}

export async function standOnGround(viewer: Viewer, layerId: string, tileset: Cesium3DTileset): Promise<void> {
  const { setError, clearError } = useLayerLoadErrorStore.getState();
  try {
    let terrain: TerrainProvider;
    let height: number;
    do {
      terrain = viewer.terrainProvider;
      height = await lowestGroundUnder(terrain, tileset);
      if (viewer.isDestroyed() || tileset.isDestroyed()) return;
    } while (viewer.terrainProvider !== terrain);
    moveTileset(tileset, raisedBy(height, tileset), () => viewer.scene.requestRender());
    clearError(layerId);
  } catch (failure) {
    setError(layerId, `The scan is not put on the terrain: ${failureText(failure)}`);
  }
}
