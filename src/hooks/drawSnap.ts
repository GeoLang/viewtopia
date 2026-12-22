import { shallow } from 'zustand/shallow';
import { getViewBounds } from '../lib/viewBounds';
import { canonicalJson } from '../projects/mergeProjectMaps';
import { drawnAtZoom, useAgentLayerStore, visibleLayers } from '../store/agentLayers';
import { featuresToGeoJSON, useDrawStore, type SnapKinds } from '../store/draw';
import { useSplitViewStore } from '../store/splitView';
import {
  frameFor,
  projectFc,
  toDegrees,
  toMeters,
  type Bbox,
  type Frame,
} from '../toolbox/projection';
import { loadTopoi } from '../toolbox/topoi';
import { SnapIndex } from '../toolbox/wasm/topoi_wasm';
import { forEachPosition } from './agentLayerBounds';

export const MAX_SNAP_CANDIDATE_VERTICES = 100_000;

export type LngLat = [number, number];
type SnapLine = GeoJSON.Position[];

export interface SnappedPosition {
  position: LngLat;
  kind: keyof SnapKinds;
}

let built: { index: SnapIndex; frame: Frame; candidates: GeoJSON.Geometry[] } | null = null;

export function freeSnapIndex(): void {
  built?.index.free();
  built = null;
}

export function buildSnapIndex(candidates: GeoJSON.Geometry[], view: Bbox, kinds: SnapKinds): void {
  const start = performance.now();
  freeSnapIndex();
  const frame = frameFor(view);
  const planar = projectFc(
    {
      type: 'FeatureCollection',
      features: candidates.map((geometry) => ({ type: 'Feature', properties: {}, geometry })),
    },
    frame,
  );
  const index = new SnapIndex(JSON.stringify(planar), JSON.stringify(kinds));
  built = { index, frame, candidates };
  performance.measure('snap-index-build', { start });
}

type SnapTarget = { feature: number } | { extra_line: number };

interface TopoiSnap {
  x: number;
  y: number;
  kind: keyof SnapKinds;
  target: SnapTarget;
}

function nearestVertex([lng, lat]: LngLat, geometry: GeoJSON.Geometry): LngLat {
  let nearest: LngLat = [lng, lat];
  let nearestDistance = Infinity;
  forEachPosition(geometry, ([vertexLng, vertexLat]) => {
    const distance = Math.hypot(vertexLng - lng, vertexLat - lat);
    if (distance >= nearestDistance) return;
    nearest = [vertexLng, vertexLat];
    nearestDistance = distance;
  });
  return nearest;
}

export function snapLngLat(
  lng: number,
  lat: number,
  toleranceMeters: number,
  extraLines: SnapLine[],
): SnappedPosition | null {
  if (!built) return null;
  const { index, frame, candidates } = built;
  const planar = (position: GeoJSON.Position) => toMeters(frame, position).slice(0, 2);
  const [x, y] = planar([lng, lat]);
  const found = index.snap(
    x,
    y,
    toleranceMeters,
    JSON.stringify(extraLines.map((line) => line.map(planar))),
  );
  if (!found) return null;

  const snap = JSON.parse(found) as TopoiSnap;
  const [snappedLng, snappedLat] = toDegrees(frame, [snap.x, snap.y]);
  const position: LngLat = [snappedLng, snappedLat];
  if (snap.kind === 'intersection' || snap.kind === 'edge') return { position, kind: snap.kind };

  const target: GeoJSON.Geometry =
    'feature' in snap.target
      ? candidates[snap.target.feature]
      : { type: 'LineString', coordinates: extraLines[snap.target.extra_line] };
  // projecting to meters and back changes the last digits, which leaves shared vertices unequal
  return { position: nearestVertex(position, target), kind: snap.kind };
}

export function snapScreenPoint(
  toLngLat: (x: number, y: number) => LngLat | null,
  { x, y }: { x: number; y: number },
  extraLines: SnapLine[],
): SnappedPosition | null {
  if (!built) return null;
  const cursor = toLngLat(x, y);
  const toleranceEdge = toLngLat(x + useDrawStore.getState().snapping.tolerancePx, y);
  if (!cursor || !toleranceEdge) return null;
  const [cursorX, cursorY] = toMeters(built.frame, cursor);
  const [edgeX, edgeY] = toMeters(built.frame, toleranceEdge);
  return snapLngLat(cursor[0], cursor[1], Math.hypot(edgeX - cursorX, edgeY - cursorY), extraLines);
}

export function pendingSnapLines(): SnapLine[] {
  const earlier = useDrawStore.getState().pending.slice(0, -1);
  return earlier.length > 0 ? [earlier] : [];
}

interface GeometryLine {
  path: number[];
  positions: GeoJSON.Position[];
  ring: boolean;
}

function geometryLines(geometry: GeoJSON.Geometry): GeometryLine[] {
  switch (geometry.type) {
    case 'LineString':
      return [{ path: [], positions: geometry.coordinates, ring: false }];
    case 'MultiLineString':
      return geometry.coordinates.map((positions, i) => ({ path: [i], positions, ring: false }));
    case 'Polygon':
      return geometry.coordinates.map((positions, i) => ({ path: [i], positions, ring: true }));
    case 'MultiPolygon':
      return geometry.coordinates.flatMap((rings, i) =>
        rings.map((positions, j) => ({ path: [i, j], positions, ring: true })),
      );
    case 'GeometryCollection':
      return geometry.geometries.flatMap((member, i) =>
        geometryLines(member).map((line) => ({ ...line, path: [i, ...line.path] })),
      );
    default:
      return [];
  }
}

export function draggedVertexSnapLines(geometry: GeoJSON.Geometry, path: number[]): SnapLine[] {
  const dragged = path[path.length - 1];
  const draggedLinePath = path.slice(0, -1).join();
  return geometryLines(geometry)
    .flatMap((line) => {
      if (line.path.join() !== draggedLinePath) return [line.positions];
      if (!line.ring) return [line.positions.slice(0, dragged), line.positions.slice(dragged + 1)];
      const open = line.positions.slice(0, -1);
      const cut = dragged % open.length;
      return [[...open.slice(cut + 1), ...open.slice(0, cut)]];
    })
    .filter((positions) => positions.length > 0);
}

function snapInputs() {
  const { features, snapping, mode, vertexEdit } = useDrawStore.getState();
  return {
    features,
    snapping,
    drawing: mode !== null || vertexEdit !== null,
    opened: vertexEdit?.opened,
    layers: useAgentLayerStore.getState().layers,
    hiddenLayerIds: useSplitViewStore.getState().viewerHiddenLayerIds,
  };
}

function candidatesInView(
  { features, layers, hiddenLayerIds, opened }: ReturnType<typeof snapInputs>,
  [west, south, east, north]: Bbox,
  zoom: number,
) {
  const drawnLayers = visibleLayers(layers).filter(
    (layer) => !hiddenLayerIds.includes(layer.id) && drawnAtZoom(layer, zoom),
  );
  const openedJson = opened && canonicalJson(opened);
  const geometries: GeoJSON.Geometry[] = [];
  let vertexCount = 0;
  for (const { geometry } of [
    ...featuresToGeoJSON(features).features,
    ...drawnLayers.flatMap((layer) => layer.geojson.features),
  ]) {
    const extent: Bbox = [Infinity, Infinity, -Infinity, -Infinity];
    let vertices = 0;
    forEachPosition(geometry, ([lng, lat]) => {
      vertices += 1;
      extent[0] = Math.min(extent[0], lng);
      extent[1] = Math.min(extent[1], lat);
      extent[2] = Math.max(extent[2], lng);
      extent[3] = Math.max(extent[3], lat);
    });
    const inView =
      extent[0] <= east && extent[2] >= west && extent[1] <= north && extent[3] >= south;
    if (!inView) continue;
    if (openedJson && canonicalJson(geometry) === openedJson) continue;
    geometries.push(geometry);
    vertexCount += vertices;
  }
  return { geometries, vertexCount };
}

function reportTooManySnapCandidates(tooManySnapCandidates: boolean): void {
  if (useDrawStore.getState().tooManySnapCandidates === tooManySnapCandidates) return;
  useDrawStore.setState({ tooManySnapCandidates });
}

export function followSnapCandidates(viewZoom: () => number) {
  let inputs = snapInputs();
  let latestRefresh = 0;

  const refresh = async () => {
    latestRefresh += 1;
    const thisRefresh = latestRefresh;
    if (!inputs.snapping.enabled) {
      freeSnapIndex();
      reportTooManySnapCandidates(false);
      return;
    }

    const { west, south, east, north } = getViewBounds();
    const view: Bbox = [west, south, east, north];
    const { geometries, vertexCount } = candidatesInView(inputs, view, viewZoom());
    const tooManySnapCandidates = vertexCount > MAX_SNAP_CANDIDATE_VERTICES;
    reportTooManySnapCandidates(tooManySnapCandidates);
    if (tooManySnapCandidates || !inputs.drawing) {
      freeSnapIndex();
      return;
    }

    await loadTopoi();
    if (thisRefresh !== latestRefresh) return;
    buildSnapIndex(geometries, view, inputs.snapping.kinds);
  };

  const refreshOnChange = () => {
    const next = snapInputs();
    if (shallow(inputs, next)) return;
    inputs = next;
    void refresh();
  };
  const unsubscribes = [useDrawStore, useAgentLayerStore, useSplitViewStore].map((store) =>
    store.subscribe(refreshOnChange),
  );
  void refresh();

  return {
    refresh,
    stop: () => {
      latestRefresh += 1;
      for (const unsubscribe of unsubscribes) unsubscribe();
      freeSnapIndex();
    },
  };
}
