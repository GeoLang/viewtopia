// @vitest-environment node
import { Cartesian3, Cartographic, Math as CesiumMath, Matrix4 } from 'cesium';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/overlay/wasm/projicio_wasm', async (original) =>
  (await import('./local-raster-setup')).projicioWasm(original as never),
);

import { placementFromFile } from '../../src/features/localIfc/placementFromFile';
import type { FilePlace } from '../../src/ifcPage/wasm/tiletopia_wasm';
import { matrixToPlacement } from '../../src/viewer/modelPlacement';

const metresOnMap = (crs: string, eastings: number, northings: number, height: number, angle: number): FilePlace => ({
  kind: 'mapConversion',
  crs,
  eastings,
  northings,
  mapUnit: { metres: 1 },
  orthogonalHeightMetres: height,
  xAxisFromGridEastRadians: angle,
});

const site = (longitude: number, latitude: number, height: number, angle: number): FilePlace => ({
  kind: 'site',
  longitudeDegrees: longitude,
  latitudeDegrees: latitude,
  heightMetres: height,
  xAxisFromEastRadians: angle,
});

// expected values from pyproj 3.7 for the middle of each real model
const REAL_FILES: [string, FilePlace, number[], [number, number, number, number]][] = [
  [
    'a viaduct in UTM 33N, turned by 80 degrees',
    metresOnMap('EPSG:32633', 504895.063, 4509260.698, 722.154, -1.396263402250142),
    [-1.0432796478271484, 247.90396118164062],
    [15.060861531561502, 40.73466457391595, 722.154, -1.3969565706754108],
  ],
  [
    'a building in US survey feet with offsets in metres',
    metresOnMap('EPSG:2272', 775885, 83315, 0, 0),
    [31.967947006225586, 39.188310623168945],
    [-75.68773680198555, 40.06553827675322, 0, -0.023352195425080654],
  ],
  [
    'a house on the southern hemisphere',
    metresOnMap('EPSG:32760', 729013.3488297004, 9063992.684697364, 1.3, 1.0471975511965979),
    [-10.371266663074493, -2.842857986688614],
    [179.0801224944256, -8.462294111623958, 1.3, 1.052542482426102],
  ],
  [
    'a house with the coordinates of its site',
    site(8.436539, 49.100435000000004, 110, 0.872664625996826),
    [6, 5],
    [8.436539362933036, 49.100505227062406, 110.00000478606671, 0.8726646212085621],
  ],
];

describe('the place of an IFC', () => {
  it.each(REAL_FILES)('is the one pyproj gives for %s', async (_name, place, center, expected) => {
    const { longitude, latitude, height, rotationDegrees } = await placementFromFile(place, center);
    const metresApart = Cartesian3.distance(
      Cartesian3.fromDegrees(longitude, latitude, height),
      Cartesian3.fromDegrees(expected[0], expected[1], expected[2]),
    );
    expect(metresApart).toBeLessThan(0.001);
    expect(CesiumMath.toRadians(rotationDegrees)).toBeCloseTo(expected[3], 6);
  });

  it('is refused with the reason for coordinates that cannot be used', async () => {
    await expect(placementFromFile({ kind: 'unusable', reason: 'zero east and zero north' }, [0, 0])).rejects.toThrow(
      'zero east and zero north',
    );
    await expect(placementFromFile(metresOnMap('EPSG:99999', 1, 1, 0, 0), [0, 0])).rejects.toThrow('EPSG:99999');
    await expect(placementFromFile(metresOnMap('EPSG:4326', 1, 1, 0, 0), [0, 0])).rejects.toThrow('not a projected');
  });

  it('moves the axes of the model along with its middle', () => {
    const matrix = matrixToPlacement({ longitude: 10, latitude: 50, height: 200, rotationDegrees: 90 });
    const moved = (x: number, y: number, z: number) => {
      // x is east, y is north and z is up at longitude 0 and latitude 0
      const inReader = new Cartesian3(6378137 + z, x, y);
      const { longitude, latitude, height } = Cartographic.fromCartesian(
        Matrix4.multiplyByPoint(matrix, inReader, new Cartesian3()),
      );
      return [CesiumMath.toDegrees(longitude), CesiumMath.toDegrees(latitude), height];
    };

    const [alongX, up] = [moved(100, 0, 0), moved(0, 0, 30)];
    expect(alongX[0]).toBeCloseTo(10, 6);
    expect(alongX[1]).toBeCloseTo(50.000899, 5);
    expect(up[0]).toBeCloseTo(10, 8);
    expect(up[1]).toBeCloseTo(50, 8);
    expect(up[2]).toBeCloseTo(230, 3);
  });
});
