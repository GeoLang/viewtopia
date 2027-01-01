import {
  BoundingSphere,
  Cartesian3,
  Cartographic,
  ClippingPlane,
  ClippingPlaneCollection,
  Color,
  Math as CesiumMath,
  Matrix3,
  Matrix4,
  OrientedBoundingBox,
  Transforms,
} from 'cesium';
import type { Cesium3DTileset } from 'cesium';
import { randomUuid } from '../../lib/randomUuid';
import { boxFacePlanes, turnedDirections, type BoxDirections, type ClippingBox } from './clippingBox';
import type { ClipAxis } from './clipping';

// Cesium3DTileset only takes an east-north-up frame for a root centre above this height
const LOWEST_SURFACE_HEIGHT_METRES = -100_000;
const EDGE_WIDTH_PIXELS = 1;
const PLANES_PER_SECTION = 1;

export interface TilesetSection {
  axis: ClipAxis;
  position: number;
  flip: boolean;
  enabled: boolean;
}

export interface FacePlane {
  id: string;
  normal: [number, number, number];
  offset: number;
}

export interface TilesetSectionRange {
  min: number;
  max: number;
}

function axisNormal(axis: ClipAxis): Cartesian3 {
  const normals: Record<ClipAxis, Cartesian3> = {
    x: Cartesian3.UNIT_X,
    y: Cartesian3.UNIT_Y,
    z: Cartesian3.UNIT_Z,
  };
  return normals[axis];
}

function untransformedRootCentre(tileset: Cesium3DTileset): Cartesian3 {
  const root = tileset.root;
  return Matrix4.multiplyByPoint(
    Matrix4.inverse(root.computedTransform, new Matrix4()),
    root.boundingSphere.center,
    new Cartesian3(),
  );
}

function isBelowSurface(point: Cartesian3): boolean {
  const cartographic: Cartographic | undefined = Cartographic.fromCartesian(point);
  return !cartographic || cartographic.height <= LOWEST_SURFACE_HEIGHT_METRES;
}

export function sectionFrameIsRootFrame(tileset: Cesium3DTileset): boolean {
  return isBelowSurface(untransformedRootCentre(tileset));
}

export function sectionFrame(tileset: Cesium3DTileset): Matrix4 {
  const root = tileset.root;
  if (sectionFrameIsRootFrame(tileset)) return root.computedTransform;
  const untransformedCentre = untransformedRootCentre(tileset);
  return Matrix4.multiply(
    root.computedTransform,
    Transforms.eastNorthUpToFixedFrame(untransformedCentre),
    new Matrix4(),
  );
}

// cesium draws a building scene layer as one tileset for each of its sublayers
const joinedTilesets = new WeakMap<Cesium3DTileset, Cesium3DTileset[]>();

export function joinTilesets(first: Cesium3DTileset, others: Cesium3DTileset[]): void {
  joinedTilesets.set(first, others);
}

export function tilesetsOfLayer(tileset: Cesium3DTileset): Cesium3DTileset[] {
  return [tileset, ...(joinedTilesets.get(tileset) ?? [])];
}

export function layerBoundingSphere(tileset: Cesium3DTileset): BoundingSphere {
  return BoundingSphere.fromBoundingSpheres(tilesetsOfLayer(tileset).map(({ boundingSphere }) => boundingSphere));
}

export function tilesetSectionRange(tileset: Cesium3DTileset, axis: ClipAxis): TilesetSectionRange {
  const { center, radius } = layerBoundingSphere(tileset);
  const centre = Matrix4.multiplyByPoint(
    Matrix4.inverse(sectionFrame(tileset), new Matrix4()),
    center,
    new Cartesian3(),
  );
  return { min: centre[axis] - radius, max: centre[axis] + radius };
}

function orientedRootBox({ root }: Cesium3DTileset): OrientedBoundingBox | null {
  // cesium's types leave out the bounding volume of a tile
  if (!('boundingVolume' in root)) return null;
  const { boundingVolume } = root;
  if (typeof boundingVolume !== 'object' || boundingVolume === null) return null;
  if (!('boundingVolume' in boundingVolume)) return null;
  const { boundingVolume: shape } = boundingVolume;
  return shape instanceof OrientedBoundingBox ? shape : null;
}

export function rootBox(tileset: Cesium3DTileset): OrientedBoundingBox {
  const { center, radius } = tileset.boundingSphere;
  return orientedRootBox(tileset) ?? new OrientedBoundingBox(center, Matrix3.fromUniformScale(radius));
}

const LARGEST_LEVEL_TILT_DEGREES = 0.1;

function levelDirections(tileset: Cesium3DTileset, centre: Cartesian3): BoxDirections {
  const axes: BoxDirections = [Cartesian3.UNIT_X, Cartesian3.UNIT_Y, Cartesian3.UNIT_Z];
  const frame = sectionFrame(tileset);
  const centreOnEarth = Matrix4.multiplyByPoint(frame, centre, new Cartesian3());
  if (isBelowSurface(centreOnEarth)) return axes;
  const fromEastNorthUp = Matrix4.multiply(
    Matrix4.inverse(frame, new Matrix4()),
    Transforms.eastNorthUpToFixedFrame(centreOnEarth),
    new Matrix4(),
  );
  const [east, north, up] = axes.map((axis) => {
    const direction = Matrix4.multiplyByPointAsVector(fromEastNorthUp, axis, new Cartesian3());
    return Cartesian3.normalize(direction, direction);
  });
  const tilt = CesiumMath.toDegrees(Cartesian3.angleBetween(up, Cartesian3.UNIT_Z));
  return tilt < LARGEST_LEVEL_TILT_DEGREES ? axes : [east, north, up];
}

// a surface that lies in a clipping plane is drawn in patches
const BOX_MARGIN_SHARE = 0.01;

export function boxAroundLayer(tileset: Cesium3DTileset): ClippingBox {
  const toSection = Matrix4.inverse(sectionFrame(tileset), new Matrix4());
  const sphereCentre = Matrix4.multiplyByPoint(
    toSection,
    layerBoundingSphere(tileset).center,
    new Cartesian3(),
  );
  const directions = levelDirections(tileset, sphereCentre);
  const rootBoxes = tilesetsOfLayer(tileset).map(rootBox).map(({ center, halfAxes }) => ({
    centre: Matrix4.multiplyByPoint(toSection, center, new Cartesian3()),
    halfAxes: [0, 1, 2].map((column) =>
      Matrix4.multiplyByPointAsVector(
        toSection,
        Matrix3.getColumn(halfAxes, column, new Cartesian3()),
        new Cartesian3(),
      ),
    ),
  }));
  const extents = directions.map((direction) => {
    const ranges = rootBoxes.map(({ centre, halfAxes }) => {
      const middle = Cartesian3.dot(centre, direction);
      const reach = halfAxes.reduce((sum, halfAxis) => sum + Math.abs(Cartesian3.dot(halfAxis, direction)), 0);
      return { low: middle - reach, high: middle + reach };
    });
    return {
      low: Math.min(...ranges.map(({ low }) => low)),
      high: Math.max(...ranges.map(({ high }) => high)),
    };
  });
  const [first, second, third] = extents.map(({ low, high }) => high - low);
  const margin = 2 * BOX_MARGIN_SHARE * Math.max(first, second, third);
  const centre = extents.reduce(
    (point, { low, high }, axis) =>
      Cartesian3.add(
        point,
        Cartesian3.multiplyByScalar(directions[axis], (low + high) / 2, new Cartesian3()),
        point,
      ),
    new Cartesian3(),
  );
  return {
    enabled: true,
    centre: [centre.x, centre.y, centre.z],
    size: [first + margin, second + margin, third + margin],
    turnDegrees: 0,
  };
}

export function boxAroundPoint(tileset: Cesium3DTileset, point: Cartesian3, side: number): ClippingBox {
  const centre = Matrix4.multiplyByPoint(
    Matrix4.inverse(sectionFrame(tileset), new Matrix4()),
    point,
    new Cartesian3(),
  );
  return { enabled: true, centre: [centre.x, centre.y, centre.z], size: [side, side, side], turnDegrees: 0 };
}

export function clippingBoxDirections(
  tileset: Cesium3DTileset,
  { centre, turnDegrees }: ClippingBox,
): BoxDirections {
  return turnedDirections(levelDirections(tileset, Cartesian3.fromArray(centre)), turnDegrees);
}

function sectionPlane({ axis, position, flip }: TilesetSection): {
  normal: Cartesian3;
  distance: number;
} {
  const towardsAxis = axisNormal(axis);
  // Cesium keeps the side where dot(normal, point) + distance is above zero
  return flip
    ? { normal: towardsAxis, distance: -position }
    : { normal: Cartesian3.negate(towardsAxis, new Cartesian3()), distance: position };
}

function faceClippingPlane({ normal, offset }: FacePlane): { normal: Cartesian3; distance: number } {
  return { normal: Cartesian3.negate(Cartesian3.fromArray(normal), new Cartesian3()), distance: offset };
}

interface HeldSection {
  axis: TilesetSection | null;
  faces: FacePlane[];
  box: ClippingBox | null;
  outlined: boolean;
}

const heldSections = new WeakMap<Cesium3DTileset, HeldSection>();
let armedTileset: Cesium3DTileset | null = null;
let tilesetWithBoxHandles: Cesium3DTileset | null = null;

function heldOf(tileset: Cesium3DTileset): HeldSection {
  const existing = heldSections.get(tileset);
  if (existing) return existing;
  const created: HeldSection = { axis: null, faces: [], box: null, outlined: true };
  heldSections.set(tileset, created);
  return created;
}

function boxPlanesOf(tileset: Cesium3DTileset, { box }: HeldSection): FacePlane[] {
  return box?.enabled ? boxFacePlanes(box, clippingBoxDirections(tileset, box)) : [];
}

function clippingPlanesOf(
  tileset: Cesium3DTileset,
  state: HeldSection,
): { normal: Cartesian3; distance: number }[] {
  const planes = [];
  if (state.axis?.enabled) planes.push(sectionPlane(state.axis));
  for (const face of [...state.faces, ...boxPlanesOf(tileset, state)]) planes.push(faceClippingPlane(face));
  if (planes.length === 0 && state.axis) planes.push(sectionPlane(state.axis));
  return planes;
}

function collectionIsClipping(state: HeldSection): boolean {
  return Boolean(state.axis?.enabled) || state.faces.length > 0 || Boolean(state.box?.enabled);
}

function stopClipping(tileset: Cesium3DTileset): void {
  for (const drawn of tilesetsOfLayer(tileset)) {
    const collection: ClippingPlaneCollection | undefined = drawn.clippingPlanes;
    if (collection) collection.enabled = false;
  }
}

function writeClipping(tileset: Cesium3DTileset, state: HeldSection): void {
  const planes = clippingPlanesOf(tileset, state);
  if (planes.length === 0) {
    stopClipping(tileset);
    return;
  }
  const enabled = collectionIsClipping(state);
  const edgeWidth = state.outlined ? EDGE_WIDTH_PIXELS : 0;
  for (const drawn of tilesetsOfLayer(tileset)) {
    const collection: ClippingPlaneCollection | undefined = drawn.clippingPlanes;
    if (collection && collection.length === planes.length) {
      planes.forEach((plane, index) => {
        const existing = collection.get(index);
        existing.normal = plane.normal;
        existing.distance = plane.distance;
      });
      collection.enabled = enabled;
      collection.edgeWidth = edgeWidth;
      collection.edgeColor = Color.RED;
      continue;
    }
    drawn.clippingPlanes = new ClippingPlaneCollection({
      planes: planes.map((plane) => new ClippingPlane(plane.normal, plane.distance)),
      enabled,
      edgeWidth,
      edgeColor: Color.RED,
      // cesium by default clips a fragment only when it lies outside every plane
      unionClippingRegions: true,
      ...(drawn === tileset
        ? {}
        : {
            modelMatrix: Matrix4.multiply(
              Matrix4.inverse(sectionFrame(drawn), new Matrix4()),
              sectionFrame(tileset),
              new Matrix4(),
            ),
          }),
    });
  }
}

const sectionListeners = new Set<() => void>();
let sectionChangeCount = 0;

export function subscribeTilesetSections(listener: () => void): () => void {
  sectionListeners.add(listener);
  return () => {
    sectionListeners.delete(listener);
  };
}

export function tilesetSectionChangeCount(): number {
  return sectionChangeCount;
}

function sectionChanged(requestRender: () => void): void {
  sectionChangeCount += 1;
  requestRender();
  for (const listener of sectionListeners) listener();
}

export function moveTileset(tileset: Cesium3DTileset, modelMatrix: Matrix4, requestRender: () => void): void {
  if (Matrix4.equals(tileset.modelMatrix, modelMatrix)) return;
  tileset.modelMatrix = modelMatrix;
  // cesium moves the root tile when the bounding sphere of its tileset is read
  tileset.boundingSphere;
  const state = heldSections.get(tileset);
  if (state?.box) state.box = { ...state.box };
  sectionChanged(requestRender);
}

export function applyTilesetSection(
  tileset: Cesium3DTileset,
  section: TilesetSection,
  requestRender: () => void,
): void {
  const state = heldOf(tileset);
  state.axis = section;
  writeClipping(tileset, state);
  sectionChanged(requestRender);
}

export function disableTilesetSection(tileset: Cesium3DTileset, requestRender: () => void): void {
  const state = heldSections.get(tileset);
  if (!state) {
    stopClipping(tileset);
    sectionChanged(requestRender);
    return;
  }
  if (state.axis) state.axis = { ...state.axis, enabled: false };
  writeClipping(tileset, state);
  sectionChanged(requestRender);
}

export function clearTilesetSection(tileset: Cesium3DTileset, requestRender: () => void): void {
  heldSections.delete(tileset);
  stopClipping(tileset);
  if (armedTileset === tileset) armedTileset = null;
  sectionChanged(requestRender);
}

export function copyTilesetSection(
  { from, to }: { from: Cesium3DTileset; to: Cesium3DTileset },
  requestRender: () => void,
): void {
  const source = heldSections.get(from);
  const copied = heldSections.get(to);
  if (
    source?.axis === copied?.axis &&
    source?.faces === copied?.faces &&
    source?.box === copied?.box &&
    source?.outlined === copied?.outlined
  ) {
    return;
  }
  if (!source) {
    clearTilesetSection(to, requestRender);
    return;
  }
  heldSections.set(to, { ...source });
  writeClipping(to, source);
  sectionChanged(requestRender);
}

export function mirrorTilesetSection(
  tilesets: { from: Cesium3DTileset; to: Cesium3DTileset },
  requestRender: () => void,
): () => void {
  const mirror = () => copyTilesetSection(tilesets, requestRender);
  mirror();
  return subscribeTilesetSections(mirror);
}

export function readFacePlanes(tileset: Cesium3DTileset): readonly FacePlane[] {
  return heldSections.get(tileset)?.faces ?? [];
}

export function addFacePlane(
  tileset: Cesium3DTileset,
  plane: FacePlane,
  requestRender: () => void,
): void {
  const state = heldOf(tileset);
  state.faces = [...state.faces, plane];
  writeClipping(tileset, state);
  sectionChanged(requestRender);
}

export function removeFacePlane(tileset: Cesium3DTileset, id: string, requestRender: () => void): void {
  const state = heldOf(tileset);
  state.faces = state.faces.filter((plane) => plane.id !== id);
  writeClipping(tileset, state);
  sectionChanged(requestRender);
}

export function replaceFacePlanes(
  tileset: Cesium3DTileset,
  faces: FacePlane[],
  requestRender: () => void,
): void {
  const state = heldOf(tileset);
  state.faces = faces;
  writeClipping(tileset, state);
  sectionChanged(requestRender);
}

export function readClippingBox(tileset: Cesium3DTileset): ClippingBox | null {
  return heldSections.get(tileset)?.box ?? null;
}

export function readClippingBoxPlanes(tileset: Cesium3DTileset): FacePlane[] {
  const state = heldSections.get(tileset);
  return state ? boxPlanesOf(tileset, state) : [];
}

export function setClippingBox(
  tileset: Cesium3DTileset,
  box: ClippingBox | null,
  requestRender: () => void,
): void {
  const state = heldOf(tileset);
  state.box = box;
  writeClipping(tileset, state);
  sectionChanged(requestRender);
}

export function clippingBoxHasHandles(tileset: Cesium3DTileset): boolean {
  return tilesetWithBoxHandles === tileset;
}

export function showClippingBoxHandles(tileset: Cesium3DTileset | null, requestRender: () => void): void {
  tilesetWithBoxHandles = tileset;
  sectionChanged(requestRender);
}

export function faceClipArmed(tileset: Cesium3DTileset): boolean {
  return armedTileset === tileset;
}

export function armedFaceClipTileset(): Cesium3DTileset | null {
  return armedTileset;
}

export function armFaceClip(tileset: Cesium3DTileset | null, requestRender: () => void): void {
  armedTileset = tileset;
  sectionChanged(requestRender);
}

export function facePlaneFromWorld(
  tileset: Cesium3DTileset,
  point: Cartesian3,
  normal: Cartesian3,
): FacePlane | null {
  const toSection = Matrix4.inverse(sectionFrame(tileset), new Matrix4());
  const localPoint = Matrix4.multiplyByPoint(toSection, point, new Cartesian3());
  const localNormal = Matrix4.multiplyByPointAsVector(toSection, normal, new Cartesian3());
  if (Cartesian3.magnitudeSquared(localNormal) === 0) return null;
  Cartesian3.normalize(localNormal, localNormal);
  return {
    id: randomUuid(),
    normal: [localNormal.x, localNormal.y, localNormal.z],
    offset: Cartesian3.dot(localNormal, localPoint),
  };
}

export function tilesetSectionOutlined(tileset: Cesium3DTileset): boolean {
  const collection: ClippingPlaneCollection | undefined = tileset.clippingPlanes;
  return collection === undefined || collection.edgeWidth > 0;
}

export function setTilesetSectionOutline(
  tileset: Cesium3DTileset,
  { visible }: { visible: boolean },
  requestRender: () => void,
): void {
  const state = heldSections.get(tileset);
  if (state) state.outlined = visible;
  for (const { clippingPlanes } of tilesetsOfLayer(tileset)) {
    // ModelClippingPlanesStageFS paints a fragment edgeColor when it lies within edgeWidth pixels of the plane
    clippingPlanes.edgeWidth = visible ? EDGE_WIDTH_PIXELS : 0;
  }
  sectionChanged(requestRender);
}

export function readTilesetSection(tileset: Cesium3DTileset): TilesetSection | null {
  const held = heldSections.get(tileset);
  if (held) return held.axis;
  const collection: ClippingPlaneCollection | undefined = tileset.clippingPlanes;
  if (!collection || collection.length !== PLANES_PER_SECTION) return null;
  const { normal, distance } = collection.get(0);
  const axes: ClipAxis[] = ['x', 'y', 'z'];
  const axis = axes.find((candidate) => normal[candidate] !== 0);
  if (!axis) return null;
  const flip = normal[axis] > 0;
  return { axis, flip, position: flip ? -distance : distance, enabled: collection.enabled };
}
