import { Cartesian3, HeadingPitchRoll, Math as CesiumMath, Matrix4, Transforms } from 'cesium';
import type { ModelPlacement } from '../store/tiles3dLayers';

export function placementFrame({ longitude, latitude, height, rotationDegrees }: ModelPlacement): Matrix4 {
  // cesium headings turn clockwise
  const turn = new HeadingPitchRoll(-CesiumMath.toRadians(rotationDegrees), 0, 0);
  return Transforms.headingPitchRollToFixedFrame(Cartesian3.fromDegrees(longitude, latitude, height), turn);
}

export function matrixToPlacement(placement: ModelPlacement): Matrix4 {
  // tiletopia's wasm reader draws every model at longitude 0, latitude 0 and height 0
  const readerFrame = Transforms.eastNorthUpToFixedFrame(Cartesian3.fromDegrees(0, 0, 0));
  const fromReaderFrame = Matrix4.inverseTransformation(readerFrame, new Matrix4());
  return Matrix4.multiply(placementFrame(placement), fromReaderFrame, new Matrix4());
}
