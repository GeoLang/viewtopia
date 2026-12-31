import { describe, expect, it, vi } from 'vitest';
import {
  BoundingSphere,
  Cartesian3,
  Matrix3,
  Matrix4,
  OrientedBoundingBox,
  Transforms,
  type Cesium3DTileset,
} from 'cesium';
import { BOX_FACES, boxWithMovedFace, type ClippingBox } from '../../src/features/scene/clippingBox';
import {
  addFacePlane,
  applyTilesetSection,
  boxAroundLayer,
  clearTilesetSection,
  clippingBoxDirections,
  copyTilesetSection,
  joinTilesets,
  readClippingBox,
  setClippingBox,
} from '../../src/features/scene/tilesetSection';

const noRender = () => undefined;

function tilesetAt(longitude: number, halfSize: Cartesian3): Cesium3DTileset {
  const placement = Transforms.eastNorthUpToFixedFrame(Cartesian3.fromDegrees(longitude, 45.5, 0));
  const center = Matrix4.getTranslation(placement, new Cartesian3());
  const halfAxes = Matrix3.multiply(
    Matrix4.getMatrix3(placement, new Matrix3()),
    Matrix3.fromScale(halfSize),
    new Matrix3(),
  );
  const boundingSphere = new BoundingSphere(center, Cartesian3.magnitude(halfSize));
  return {
    root: {
      computedTransform: placement,
      boundingSphere,
      boundingVolume: { boundingVolume: new OrientedBoundingBox(center, halfAxes) },
    },
    boundingSphere,
    clippingPlanes: undefined,
  } as unknown as Cesium3DTileset;
}

const building = () => tilesetAt(-73.5, new Cartesian3(20, 10, 5));

function isDrawn({ clippingPlanes }: Cesium3DTileset, [x, y, z]: [number, number, number]): boolean {
  const point = new Cartesian3(x, y, z);
  return Array.from({ length: clippingPlanes.length }, (_, index) => clippingPlanes.get(index)).every(
    ({ normal, distance }) => Cartesian3.dot(normal, point) + distance > 0,
  );
}

const BOX: ClippingBox = { enabled: true, centre: [2, 1, 0], size: [8, 4, 2], turnDegrees: 0 };

describe('a clipping box', () => {
  it('starts just outside the layer', () => {
    const { centre, size } = boxAroundLayer(building());

    for (const coordinate of centre) expect(coordinate).toBeCloseTo(0, 5);
    expect(size[0]).toBeCloseTo(40.8, 5);
    expect(size[1]).toBeCloseTo(20.8, 5);
    expect(size[2]).toBeCloseTo(10.8, 5);
  });

  it('draws only what is inside it', () => {
    const tileset = building();
    setClippingBox(tileset, BOX, noRender);

    expect(tileset.clippingPlanes.enabled).toBe(true);
    expect(tileset.clippingPlanes.unionClippingRegions).toBe(true);
    expect(isDrawn(tileset, [5.9, 2.9, 0.9])).toBe(true);
    expect(isDrawn(tileset, [6.1, 1, 0])).toBe(false);
    expect(isDrawn(tileset, [-2.1, 1, 0])).toBe(false);
    expect(isDrawn(tileset, [2, 3.1, 0])).toBe(false);
    expect(isDrawn(tileset, [2, 1, -1.1])).toBe(false);
  });

  it('turns about its middle', () => {
    const tileset = building();
    setClippingBox(tileset, { ...BOX, turnDegrees: 90 }, noRender);

    expect(isDrawn(tileset, [2, 4.9, 0])).toBe(true);
    expect(isDrawn(tileset, [5.9, 1, 0])).toBe(false);

    setClippingBox(tileset, { ...BOX, turnDegrees: 45 }, noRender);
    expect(isDrawn(tileset, [4.5, 3.5, 0])).toBe(true);
    expect(isDrawn(tileset, [4.5, -1.5, 0])).toBe(false);
  });

  it('cuts together with the axis section and the face planes, and leaves them when it is off', () => {
    const tileset = building();
    applyTilesetSection(tileset, { axis: 'x', position: 4, flip: false, enabled: true }, noRender);
    addFacePlane(tileset, { id: 'face', normal: [0, 1, 0], offset: 2 }, noRender);
    setClippingBox(tileset, BOX, noRender);

    expect(tileset.clippingPlanes.length).toBe(8);
    expect(isDrawn(tileset, [3, 1, 0])).toBe(true);
    expect(isDrawn(tileset, [5, 1, 0])).toBe(false);
    expect(isDrawn(tileset, [3, 2.5, 0])).toBe(false);

    setClippingBox(tileset, { ...BOX, enabled: false }, noRender);
    expect(isDrawn(tileset, [-10, 1, 0])).toBe(true);
    expect(isDrawn(tileset, [5, 1, 0])).toBe(false);
  });

  it('draws the whole layer again when it is the only cut and is turned off or cleared', () => {
    const tileset = building();
    setClippingBox(tileset, BOX, noRender);
    setClippingBox(tileset, { ...BOX, enabled: false }, noRender);
    expect(tileset.clippingPlanes.enabled).toBe(false);

    setClippingBox(tileset, BOX, noRender);
    clearTilesetSection(tileset, noRender);
    expect(tileset.clippingPlanes.enabled).toBe(false);
    expect(readClippingBox(tileset)).toBeNull();
  });

  it('moves one face and leaves the opposite one in place', () => {
    const directions = clippingBoxDirections(building(), BOX);
    const [, lowFace] = BOX_FACES;

    const grown = boxWithMovedFace(BOX, directions, { face: lowFace, metres: 3 });
    expect(grown.size).toEqual([11, 4, 2]);
    expect(grown.centre[0]).toBeCloseTo(0.5, 9);

    const crossed = boxWithMovedFace(BOX, directions, { face: lowFace, metres: -100 });
    expect(crossed.size[0]).toBeCloseTo(0.1, 9);
    expect(crossed.centre[0] + crossed.size[0] / 2).toBeCloseTo(6, 9);
  });

  it('cuts every tileset of one layer at the same place on earth', () => {
    const first = building();
    const beside = tilesetAt(-73.499, new Cartesian3(20, 10, 5));
    joinTilesets(first, [beside]);
    setClippingBox(first, BOX, noRender);

    const { modelMatrix } = beside.clippingPlanes;
    const placed = Matrix4.multiply(beside.root.computedTransform, modelMatrix, new Matrix4());
    expect(Matrix4.equalsEpsilon(placed, first.root.computedTransform, 1e-6)).toBe(true);
    expect(beside.clippingPlanes.length).toBe(6);
    expect(boxAroundLayer(first).size[0]).toBeGreaterThan(100);

    setClippingBox(first, null, noRender);
    expect(beside.clippingPlanes.enabled).toBe(false);
  });

  it('stands upright on a tileset of the whole earth', () => {
    const earth = {
      root: { computedTransform: Matrix4.IDENTITY, boundingSphere: new BoundingSphere(Cartesian3.ZERO, 6_400_000) },
      boundingSphere: new BoundingSphere(Cartesian3.ZERO, 6_400_000),
    } as unknown as Cesium3DTileset;
    const { x, y, z } = Cartesian3.fromDegrees(0, 45, 0);

    const [east, north, up] = clippingBoxDirections(earth, { ...BOX, centre: [x, y, z] });

    expect(east.y).toBeCloseTo(1, 9);
    expect(north.z).toBeCloseTo(Math.SQRT1_2, 9);
    expect(up.x).toBeCloseTo(Math.SQRT1_2, 9);
  });

  it('stands upright and fits on a layer whose frame lies on its side', () => {
    const tileset = building();
    const onItsSide = Matrix4.multiplyByMatrix3(
      tileset.root.computedTransform,
      Matrix3.fromRotationX(Math.PI / 2),
      new Matrix4(),
    );
    Object.assign(tileset.root, { computedTransform: onItsSide });

    const box = boxAroundLayer(tileset);
    const up = Matrix4.multiplyByPointAsVector(
      onItsSide,
      clippingBoxDirections(tileset, box)[2],
      new Cartesian3(),
    );

    expect(Cartesian3.dot(up, tileset.boundingSphere.center)).toBeGreaterThan(6_300_000);
    expect(box.size[0]).toBeCloseTo(40.8, 5);
    expect(box.size[1]).toBeCloseTo(20.8, 5);
    expect(box.size[2]).toBeCloseTo(10.8, 5);
  });

  it('is copied to the older version of a model beside it', () => {
    const newer = building();
    const older = building();
    setClippingBox(newer, BOX, noRender);
    const requestRender = vi.fn();

    copyTilesetSection({ from: newer, to: older }, requestRender);
    expect(older.clippingPlanes.length).toBe(6);
    copyTilesetSection({ from: newer, to: older }, requestRender);
    expect(requestRender).toHaveBeenCalledTimes(1);
  });
});
