import { Cartesian3, Cartographic, Math as CesiumMath, Matrix4, Transforms } from 'cesium';
import type { FilePlace } from '../../ifcPage/wasm/tiletopia_wasm';
import { coordinatesToLonLat, metresPerProjectedUnit } from '../../overlay/projicio';
import type { ModelPlacement } from '../../store/tiles3dLayers';
import { placementFrame } from '../../viewer/modelPlacement';

type MapConversion = Extract<FilePlace, { kind: 'mapConversion' }>;

export function placementBeside(origin: ModelPlacement, [x, y]: number[]): ModelPlacement {
  const shift = Matrix4.fromTranslation(new Cartesian3(x, y, 0));
  const frame = Matrix4.multiply(placementFrame(origin), shift, new Matrix4());
  const { longitude, latitude, height } = Cartographic.fromCartesian(
    Matrix4.getTranslation(frame, new Cartesian3()),
  );
  return {
    longitude: CesiumMath.toDegrees(longitude),
    latitude: CesiumMath.toDegrees(latitude),
    height,
    rotationDegrees: -CesiumMath.toDegrees(Transforms.fixedFrameToHeadingPitchRoll(frame).heading),
  };
}

const METRES_ALONG_X_AXIS = 10;

async function placementOnGrid(place: MapConversion, mapUnitMetres: number, [x, y]: number[]): Promise<ModelPlacement> {
  const { crs, eastings, northings, orthogonalHeightMetres: height, xAxisFromGridEastRadians } = place;
  const crsUnitMetres = await metresPerProjectedUnit(crs);
  if (crsUnitMetres === undefined) throw new Error(`${crs} is not a projected coordinate system.`);
  const [sine, cosine] = [Math.sin(xAxisFromGridEastRadians), Math.cos(xAxisFromGridEastRadians)];
  const onGrid = (alongX: number) => [
    (eastings * mapUnitMetres + cosine * alongX - sine * y) / crsUnitMetres,
    (northings * mapUnitMetres + sine * alongX + cosine * y) / crsUnitMetres,
  ];
  const [longitude, latitude, nextLongitude, nextLatitude] = await coordinatesToLonLat(
    crs,
    Float64Array.from([...onGrid(x), ...onGrid(x + METRES_ALONG_X_AXIS)]),
  );
  const eastNorthUp = Transforms.eastNorthUpToFixedFrame(Cartesian3.fromDegrees(longitude, latitude, height));
  const xAxis = Matrix4.multiplyByPoint(
    Matrix4.inverseTransformation(eastNorthUp, new Matrix4()),
    Cartesian3.fromDegrees(nextLongitude, nextLatitude, height),
    new Cartesian3(),
  );
  return { longitude, latitude, height, rotationDegrees: CesiumMath.toDegrees(Math.atan2(xAxis.y, xAxis.x)) };
}

export async function placementFromFile(place: FilePlace, center: number[]): Promise<ModelPlacement> {
  if (place.kind === 'unusable') throw new Error(place.reason);
  if (place.kind === 'site') {
    const { longitudeDegrees: longitude, latitudeDegrees: latitude, heightMetres: height } = place;
    const rotationDegrees = CesiumMath.toDegrees(place.xAxisFromEastRadians);
    return placementBeside({ longitude, latitude, height, rotationDegrees }, center);
  }
  if (place.mapUnit !== 'degree') return placementOnGrid(place, place.mapUnit.metres, center);
  const { crs, eastings, northings, orthogonalHeightMetres: height } = place;
  const [longitude, latitude] = await coordinatesToLonLat(crs, Float64Array.from([eastings, northings]));
  const rotationDegrees = CesiumMath.toDegrees(place.xAxisFromGridEastRadians);
  return placementBeside({ longitude, latitude, height, rotationDegrees }, center);
}
