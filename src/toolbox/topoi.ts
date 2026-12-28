/**
 * Vector ops backed by topoi compiled to WASM (src/toolbox/wasm/), the same
 * geometry engine the platform runs server-side. The module must be initialized
 * before any call: the app does it with loadTopoi, tests with initSync over the
 * file bytes.
 *
 * Collections cross the boundary as GeoJSON text and every op runs in meters,
 * so each wrapper projects its inputs into one shared frame and unprojects the
 * result. Buffer, simplify, orthogonalize and the line tools give each feature a frame of its own. Distances,
 * tolerances and cell sizes are therefore meters.
 */
import initializeWasm, * as wasm from './wasm/topoi_wasm';
import {
  bboxOf,
  frameFor,
  projectBbox,
  projectFc,
  unprojectFc,
  type Bbox,
  type Frame,
} from './projection';

type Fc = GeoJSON.FeatureCollection;

export type OverlayOp = 'intersection' | 'difference' | 'clip' | 'symmetric-difference';
export type JoinPredicate = 'intersects' | 'within' | 'nearest';
export type GridKind = 'square' | 'hex';
export type LineEnd = 'start' | 'end';

export interface ValidationIssue {
  kind: string;
  message: string;
}

export interface ValidateReport {
  valid: boolean;
  invalid: { feature: number; issues: ValidationIssue[] }[];
}

let initialization: ReturnType<typeof initializeWasm> | null = null;

export async function loadTopoi(): Promise<void> {
  initialization ??= initializeWasm({
    module_or_path: new URL('./wasm/topoi_wasm_bg.wasm', import.meta.url),
  });
  await initialization;
}

function planar(fc: Fc, frame: Frame): string {
  return JSON.stringify(projectFc(fc, frame));
}

function geographic(json: string, frame: Frame): Fc {
  return unprojectFc(JSON.parse(json) as Fc, frame);
}

function eachInItsOwnFrame(fc: Fc, run: (planarJson: string, index: number) => string): Fc {
  const features = fc.features.flatMap((feature, index) => {
    if (!feature.geometry) return [feature];
    const single: Fc = { type: 'FeatureCollection', features: [feature] };
    const frame = frameFor(bboxOf([single]));
    return geographic(run(planar(single, frame), index), frame).features;
  });
  return { type: 'FeatureCollection', features };
}

export function topoiBuffer(fc: Fc, distance: number, segments: number): Fc {
  return eachInItsOwnFrame(fc, (json) => wasm.fcBuffer(json, distance, segments));
}

export function topoiSquareBuffer(fc: Fc, distance: number): Fc {
  return eachInItsOwnFrame(fc, (json) => wasm.fcBufferWithSquareCorners(json, distance));
}

export function topoiSimplify(fc: Fc, tolerance: number): Fc {
  return eachInItsOwnFrame(fc, (json) => wasm.fcSimplify(json, tolerance));
}

function withFeatureNumber(index: number, run: () => string): string {
  try {
    return run();
  } catch (error) {
    throw new Error(`feature ${index + 1}: ${(error as Error).message}`, { cause: error });
  }
}

export function topoiPointsAlongLines(fc: Fc, distance: number): Fc {
  return eachInItsOwnFrame(fc, (json, index) =>
    withFeatureNumber(index, () => wasm.pointsAlongFeature(json, distance)),
  );
}

export function topoiSplitLines(fc: Fc, length: number): Fc {
  return eachInItsOwnFrame(fc, (json, index) =>
    withFeatureNumber(index, () => wasm.splitFeatureByLength(json, length)),
  );
}

export function topoiParallelLines(fc: Fc, distance: number): Fc {
  return eachInItsOwnFrame(fc, (json, index) =>
    withFeatureNumber(index, () => wasm.parallelFeature(json, distance)),
  );
}

export function topoiLinesToAreas(fc: Fc): Fc {
  const frame = frameFor(bboxOf([fc]));
  return geographic(wasm.fcLinesToAreas(planar(fc, frame)), frame);
}

export function topoiCentroid(fc: Fc): Fc {
  const frame = frameFor(bboxOf([fc]));
  return geographic(wasm.fcCentroid(planar(fc, frame)), frame);
}

export function topoiConvexHull(fc: Fc): Fc {
  const frame = frameFor(bboxOf([fc]));
  return geographic(wasm.fcConvexHull(planar(fc, frame)), frame);
}

export function topoiConcaveHull(fc: Fc, longestEdge: number): Fc {
  const frame = frameFor(bboxOf([fc]));
  return geographic(wasm.fcConcaveHull(planar(fc, frame), longestEdge), frame);
}

export function topoiTriangulation(fc: Fc): Fc {
  const frame = frameFor(bboxOf([fc]));
  return geographic(wasm.fcDelaunay(planar(fc, frame)), frame);
}

export function topoiDissolve(fc: Fc, by: string | null): Fc {
  const frame = frameFor(bboxOf([fc]));
  return geographic(wasm.fcDissolve(planar(fc, frame), by || null), frame);
}

export function topoiOverlay(a: Fc, b: Fc, op: OverlayOp): Fc {
  const frame = frameFor(bboxOf([a, b]));
  return geographic(wasm.fcOverlay(planar(a, frame), planar(b, frame), op), frame);
}

export interface GeometryPair {
  first: GeoJSON.Geometry | null;
  second: GeoJSON.Geometry | null;
}

export function topoiPairOverlaps(pairs: GeometryPair[]): (GeoJSON.Geometry | null)[] {
  const single = (geometry: GeoJSON.Geometry): Fc => ({
    type: 'FeatureCollection',
    features: [{ type: 'Feature', properties: {}, geometry }],
  });
  return pairs.map(({ first, second }) => {
    if (!first || !second) return null;
    const overlap = topoiOverlay(single(first), single(second), 'intersection');
    return overlap.features[0]?.geometry ?? null;
  });
}

export function topoiCutAreas(areas: Fc, lines: Fc): Fc {
  const frame = frameFor(bboxOf([areas, lines]));
  return geographic(wasm.fcCutAreas(planar(areas, frame), planar(lines, frame)), frame);
}

export function topoiClipRect(fc: Fc, rect: Bbox): Fc {
  const frame = frameFor(bboxOf([fc], [rect]));
  const [minX, minY, maxX, maxY] = projectBbox(rect, frame);
  return geographic(wasm.fcClipRect(planar(fc, frame), minX, minY, maxX, maxY), frame);
}

export function topoiVoronoi(fc: Fc, envelope: Bbox): Fc {
  const frame = frameFor(bboxOf([fc], [envelope]));
  const [minX, minY, maxX, maxY] = projectBbox(envelope, frame);
  return geographic(wasm.fcVoronoi(planar(fc, frame), minX, minY, maxX, maxY), frame);
}

export function topoiGrid(extent: Bbox, cellSize: number, kind: GridKind): Fc {
  const frame = frameFor(extent);
  const [minX, minY, maxX, maxY] = projectBbox(extent, frame);
  return geographic(wasm.fcGrid(minX, minY, maxX, maxY, cellSize, kind), frame);
}

export function topoiSpatialJoin(
  target: Fc,
  source: Fc,
  predicate: JoinPredicate,
  prefix: string,
): Fc {
  const frame = frameFor(bboxOf([target, source]));
  return geographic(
    wasm.fcSpatialJoin(planar(target, frame), planar(source, frame), predicate, prefix),
    frame,
  );
}

export function topoiMakeValid(fc: Fc): Fc {
  const frame = frameFor(bboxOf([fc]));
  return geographic(wasm.fcMakeValid(planar(fc, frame)), frame);
}

export interface LineRepairChanges {
  duplicates_removed: number;
  ends_joined: number;
  collapsed_removed: number;
  crossings_cut: number;
  loose_ends_removed: number;
}

export interface AreaRepairChanges {
  shapes_repaired: number;
  without_area_removed: number;
  duplicates_removed: number;
  border_points_joined: number;
  gaps_closed: number;
  holes_filled: number;
}

export interface Repaired<Changes> {
  collection: Fc;
  changes: Changes;
}

function repairedInOneFrame<Changes>(
  fc: Fc,
  run: (planarJson: string) => string,
): Repaired<Changes> {
  const frame = frameFor(bboxOf([fc]));
  const { collection, changes } = JSON.parse(run(planar(fc, frame))) as Repaired<Changes>;
  return { collection: unprojectFc(collection, frame), changes };
}

export function topoiRepairLines(
  fc: Fc,
  snapDistance: number,
  cutCrossings: boolean,
  shortestLooseEnd: number,
): Repaired<LineRepairChanges> {
  return repairedInOneFrame(fc, (json) =>
    wasm.fcRepairLines(json, snapDistance, cutCrossings, shortestLooseEnd),
  );
}

export function topoiRepairAreas(
  fc: Fc,
  snapDistance: number,
  largestHole: number,
): Repaired<AreaRepairChanges> {
  return repairedInOneFrame(fc, (json) => wasm.fcRepairAreas(json, snapDistance, largestHole));
}

export function topoiReshape(target: Fc, sketch: Fc, touchTolerance: number): Fc {
  const frame = frameFor(bboxOf([target, sketch]));
  return geographic(
    wasm.reshapeFeature(planar(target, frame), planar(sketch, frame), touchTolerance),
    frame,
  );
}

export function topoiOrthogonalize(fc: Fc, angleThresholdDegrees: number): Fc {
  return eachInItsOwnFrame(fc, (json) => wasm.orthogonalizeFeature(json, angleThresholdDegrees));
}

export function topoiExtendLine(line: Fc, end: LineEnd, target: Fc, touchTolerance: number): Fc {
  const frame = frameFor(bboxOf([line, target]));
  return geographic(
    wasm.extendLine(planar(line, frame), end, planar(target, frame), touchTolerance),
    frame,
  );
}

export function topoiTrimLine(line: Fc, end: LineEnd, target: Fc, touchTolerance: number): Fc {
  const frame = frameFor(bboxOf([line, target]));
  return geographic(
    wasm.trimLine(planar(line, frame), end, planar(target, frame), touchTolerance),
    frame,
  );
}

/** A report rather than a collection, so nothing comes back to unproject. */
export function topoiValidate(fc: Fc): ValidateReport {
  const frame = frameFor(bboxOf([fc]));
  return JSON.parse(wasm.fcValidate(planar(fc, frame))) as ValidateReport;
}

export function topoiSkeleton(fc: Fc): Fc {
  return eachInItsOwnFrame(fc, (json, index) => withFeatureNumber(index, () => wasm.skeletonOfFeature(json)));
}
