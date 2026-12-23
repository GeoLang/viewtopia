import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type * as maplibregl from 'maplibre-gl';

const VIEW = { west: 6.99, south: 44.99, east: 7.01, north: 45.01, centerLng: 7, centerLat: 45 };

vi.mock('../../src/lib/viewBounds', () => ({ getViewBounds: () => VIEW }));

import { initSync } from '../../src/toolbox/wasm/topoi_wasm';
import {
  MAX_SNAP_CANDIDATE_VERTICES,
  buildSnapIndex,
  draggedVertexSnapLines,
  followSnapCandidates,
  freeSnapIndex,
  snapLngLat,
} from '../../src/hooks/drawSnap';
import { useDrawMapLibre } from '../../src/hooks/useDrawMapLibre';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { useDrawStore, type DrawnFeature } from '../../src/store/draw';
import { useSplitViewStore } from '../../src/store/splitView';
import { frameFor, toDegrees, toMeters, type Bbox } from '../../src/toolbox/projection';

beforeAll(() => {
  const wasmPath = join(process.cwd(), 'src/toolbox/wasm/topoi_wasm_bg.wasm');
  initSync({ module: readFileSync(wasmPath) });
});

const view: Bbox = [VIEW.west, VIEW.south, VIEW.east, VIEW.north];
const frame = frameFor(view);
const ALL_KINDS = { endpoint: true, vertex: true, intersection: true, edge: true };

function at(x: number, y: number): [number, number] {
  const [lng, lat] = toDegrees(frame, [x, y]);
  return [lng, lat];
}

function line(...meters: [number, number][]): GeoJSON.LineString {
  return { type: 'LineString', coordinates: meters.map(([x, y]) => at(x, y)) };
}

const SQUARE: GeoJSON.Polygon = {
  type: 'Polygon',
  coordinates: [[at(0, 0), at(100, 0), at(100, 100), at(0, 100), at(0, 0)]],
};

function snapMeters(x: number, y: number, tolerance: number, extraLines: GeoJSON.Position[][] = []) {
  return snapLngLat(...at(x, y), tolerance, extraLines);
}

beforeEach(() => {
  useDrawStore.setState(useDrawStore.getInitialState());
  useAgentLayerStore.setState(useAgentLayerStore.getInitialState());
  useSplitViewStore.setState(useSplitViewStore.getInitialState());
});

afterEach(freeSnapIndex);

describe('snapLngLat', () => {
  it('returns the exact polygon vertex within the tolerance', () => {
    buildSnapIndex([SQUARE], view, ALL_KINDS);
    expect(snapMeters(-3, 0, 5)).toEqual({ position: SQUARE.coordinates[0][0], kind: 'vertex' });
    expect(snapMeters(-6, 0, 5)).toBeNull();
  });

  it('snaps to every geometry type at its exact vertex', () => {
    const point: GeoJSON.Point = { type: 'Point', coordinates: at(200, 0) };
    const points: GeoJSON.MultiPoint = { type: 'MultiPoint', coordinates: [at(300, 0), at(320, 0)] };
    const lines: GeoJSON.MultiLineString = {
      type: 'MultiLineString',
      coordinates: [[at(400, 0), at(420, 0)], [at(400, 50), at(420, 50)]],
    };
    const hole = [at(20, 20), at(40, 20), at(40, 40), at(20, 20)];
    const plots: GeoJSON.MultiPolygon = {
      type: 'MultiPolygon',
      coordinates: [[...SQUARE.coordinates, hole], [[at(500, 0), at(520, 0), at(520, 20), at(500, 0)]]],
    };
    const nothing: GeoJSON.GeometryCollection = { type: 'GeometryCollection', geometries: [] };
    const nested: GeoJSON.GeometryCollection = {
      type: 'GeometryCollection',
      geometries: [nothing, { type: 'Point', coordinates: at(600, 0) }],
    };
    buildSnapIndex([point, nothing, points, lines, plots, nested], view, ALL_KINDS);

    const vertices = [
      point.coordinates,
      points.coordinates[1],
      hole[1],
      plots.coordinates[1][0][2],
      at(600, 0),
    ];
    for (const vertex of vertices) {
      const [x, y] = toMeters(frame, vertex);
      expect(snapMeters(x + 1, y, 5)).toEqual({ position: vertex, kind: 'vertex' });
    }
    expect(snapMeters(421, 50, 5)).toEqual({ position: lines.coordinates[1][1], kind: 'endpoint' });
  });

  it('returns the intersection over a closer edge', () => {
    buildSnapIndex([line([-50, 0], [50, 0]), line([0, -50], [0, 50])], view, ALL_KINDS);
    const snapped = snapMeters(3, 1, 5);
    expect(snapped?.kind).toBe('intersection');
    expect(snapped?.position).toEqual([expect.closeTo(7, 9), expect.closeTo(45, 9)]);

    buildSnapIndex([line([-50, 0], [50, 0]), line([0, -50], [0, 50])], view, {
      ...ALL_KINDS,
      intersection: false,
    });
    expect(snapMeters(3, 1, 5)?.kind).toBe('edge');
  });

  it('returns a vertex of the pending sketch', () => {
    buildSnapIndex([], view, ALL_KINDS);
    const pending = [at(20, 20), at(60, 20)];
    expect(snapMeters(18, 21, 5, [pending])).toEqual({ position: pending[0], kind: 'vertex' });
    expect(snapMeters(18, 21, 5, [[pending[0]]])).toEqual({ position: pending[0], kind: 'vertex' });
  });
});

describe('draggedVertexSnapLines', () => {
  const RING: GeoJSON.Position[] = [[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]];

  it('cuts a ring open at the dragged vertex', () => {
    const polygon: GeoJSON.Polygon = { type: 'Polygon', coordinates: [RING] };
    expect(draggedVertexSnapLines(polygon, [0, 1])).toEqual([[[1, 1], [0, 1], [0, 0]]]);
    const withoutFirst = [[[1, 0], [1, 1], [0, 1]]];
    expect(draggedVertexSnapLines(polygon, [0, 0])).toEqual(withoutFirst);
    expect(draggedVertexSnapLines(polygon, [0, 4])).toEqual(withoutFirst);
  });

  it('cuts a line in two and leaves the other members whole', () => {
    const collection: GeoJSON.GeometryCollection = {
      type: 'GeometryCollection',
      geometries: [
        { type: 'LineString', coordinates: [[0, 0], [1, 0], [2, 0], [3, 0]] },
        { type: 'MultiPolygon', coordinates: [[RING]] },
        { type: 'Point', coordinates: [5, 5] },
      ],
    };
    expect(draggedVertexSnapLines(collection, [0, 1])).toEqual([[[0, 0]], [[2, 0], [3, 0]], RING]);
    expect(draggedVertexSnapLines(collection, [0, 0])).toEqual([[[1, 0], [2, 0], [3, 0]], RING]);
  });
});

function enableSnapping() {
  const { snapping, setSnapping } = useDrawStore.getState();
  setSnapping({ ...snapping, enabled: true });
}

function addLayer(id: string, geometry: GeoJSON.Geometry) {
  useAgentLayerStore.getState().addLayer({
    id,
    name: id,
    geojson: { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry }] },
  });
}

describe('followSnapCandidates', () => {
  let candidates: ReturnType<typeof followSnapCandidates>;

  afterEach(() => candidates.stop());

  async function follow(zoom = 14) {
    candidates = followSnapCandidates(() => zoom);
    await candidates.refresh();
  }

  it('has an index only while snapping is on and a shape is being drawn', async () => {
    addLayer('plots', SQUARE);
    enableSnapping();
    await follow();
    expect(snapMeters(-3, 0, 5)).toBeNull();

    useDrawStore.getState().setMode('line');
    await vi.waitFor(() => expect(snapMeters(-3, 0, 5)?.kind).toBe('vertex'));

    useDrawStore.getState().setMode(null);
    expect(snapMeters(-3, 0, 5)).toBeNull();
  });

  it('leaves out layers that are hidden, outside their zoom range or left out of the viewer pane', async () => {
    addLayer('plots', SQUARE);
    enableSnapping();
    useDrawStore.getState().setMode('line');
    await follow();
    expect(snapMeters(-3, 0, 5)).not.toBeNull();

    useAgentLayerStore.getState().setLayerVisible('plots', false);
    await candidates.refresh();
    expect(snapMeters(-3, 0, 5)).toBeNull();

    useAgentLayerStore.getState().setLayerVisible('plots', true);
    useAgentLayerStore.getState().setZoomRange('plots', { min: 16, max: 20 });
    await candidates.refresh();
    expect(snapMeters(-3, 0, 5)).toBeNull();

    useAgentLayerStore.getState().setZoomRange('plots', null);
    useSplitViewStore.getState().hideLayerInPane(0, 'plots');
    await candidates.refresh();
    expect(snapMeters(-3, 0, 5)).toBeNull();
  });

  it('leaves out the layer copy of the geometry whose vertices are edited', async () => {
    addLayer('plots', SQUARE);
    addLayer('fence', line([200, 0], [200, 50]));
    enableSnapping();
    useDrawStore.getState().startVertexEdit(structuredClone(SQUARE));
    await follow();
    expect(snapMeters(-3, 0, 5)).toBeNull();
    expect(snapMeters(203, 0, 5)?.kind).toBe('endpoint');
  });

  it('reports a view with too many vertices instead of building an index', async () => {
    const positions = Array.from({ length: MAX_SNAP_CANDIDATE_VERTICES }, (_, i) => at(i / 1000, 0));
    addLayer('trace', { type: 'LineString', coordinates: positions });
    enableSnapping();
    useDrawStore.getState().setMode('line');
    await follow();
    expect(useDrawStore.getState().tooManySnapCandidates).toBe(false);
    expect(snapMeters(-3, 0, 5)?.kind).toBe('endpoint');

    addLayer('plots', SQUARE);
    await candidates.refresh();
    expect(useDrawStore.getState().tooManySnapCandidates).toBe(true);
    expect(snapMeters(-3, 0, 5)).toBeNull();
  });
});

type MapHandler = (event: unknown) => void;

const PIXELS_PER_METER = 2;

function fakeMap() {
  const handlers = new Map<string, MapHandler[]>();
  const sources = new Map<string, { data: GeoJSON.FeatureCollection }>();
  const map = {
    on: (event: string, handler: MapHandler) => {
      handlers.set(event, [...(handlers.get(event) ?? []), handler]);
    },
    off: (event: string, handler: MapHandler) => {
      handlers.set(event, (handlers.get(event) ?? []).filter((known) => known !== handler));
    },
    once: () => {},
    isStyleLoaded: () => true,
    getStyle: () => ({}),
    getZoom: () => 14,
    getCanvas: () => ({ style: {} }),
    getSource: (id: string) => {
      const source = sources.get(id);
      return source && { setData: (data: GeoJSON.FeatureCollection) => sources.set(id, { data }) };
    },
    addSource: (id: string, source: { data: GeoJSON.FeatureCollection }) => sources.set(id, source),
    removeSource: (id: string) => sources.delete(id),
    getLayer: () => ({}),
    addLayer: () => {},
    removeLayer: () => {},
    dragPan: { enable: () => {}, disable: () => {} },
    unproject: ([x, y]: [number, number]) => {
      const [lng, lat] = at(x / PIXELS_PER_METER, -y / PIXELS_PER_METER);
      return { lng, lat };
    },
    queryRenderedFeatures: () => [{ properties: { path: '[1]' } }],
  };
  return {
    map,
    points: (id: string) =>
      sources.get(id)?.data.features.map((feature) => (feature.geometry as GeoJSON.Point).coordinates),
    fire: (type: string, x: number, y: number) => {
      const point = { x: x * PIXELS_PER_METER, y: -y * PIXELS_PER_METER };
      const event = {
        target: map,
        point,
        lngLat: map.unproject([point.x, point.y]),
        preventDefault: () => {},
      };
      act(() => {
        for (const handler of handlers.get(type) ?? []) handler(event);
      });
    },
  };
}

describe('snapping on a MapLibre map', () => {
  const plot: DrawnFeature = {
    id: 'plot',
    type: 'Polygon',
    coords: SQUARE.coordinates[0].slice(0, 4) as [number, number][],
    color: '#fff',
    lineWidth: 2,
  };
  const corner = SQUARE.coordinates[0][0];

  function renderOn(fake: ReturnType<typeof fakeMap>) {
    enableSnapping();
    useDrawStore.setState({ features: [plot] });
    const mapRef = { current: fake.map as unknown as maplibregl.Map };
    renderHook(() => useDrawMapLibre(mapRef));
  }

  const indexIsBuilt = () => vi.waitFor(() => expect(snapMeters(100, 101, 5)).not.toBeNull());

  it('marks the snapped point under the pointer and draws the click there', async () => {
    const fake = fakeMap();
    renderOn(fake);
    act(() => useDrawStore.getState().setMode('line'));
    await indexIsBuilt();

    fake.fire('mousemove', -3, 0);
    await vi.waitFor(() => expect(fake.points('draw-snap-point')).toEqual([corner]));
    fake.fire('click', -3, 0);
    expect(useDrawStore.getState().pending).toEqual([corner]);

    fake.fire('click', -30, 0);
    expect(useDrawStore.getState().pending[1]).toEqual([
      expect.closeTo(at(-30, 0)[0], 9),
      expect.closeTo(at(-30, 0)[1], 9),
    ]);

    act(() => useDrawStore.getState().setMode(null));
    expect(fake.points('draw-snap-point')).toEqual([]);
  });

  it('snaps a dragged vertex in the preview and on release', async () => {
    const fake = fakeMap();
    renderOn(fake);
    act(() => useDrawStore.getState().startVertexEdit(line([-50, -50], [-40, 0], [-50, 50])));
    await indexIsBuilt();

    fake.fire('mousedown', -40, 0);
    fake.fire('mousemove', -3, 0);
    await vi.waitFor(() => expect(fake.points('draw-vertex-edit')?.[1]).toEqual(corner));
    expect(fake.points('draw-snap-point')).toEqual([corner]);

    fake.fire('mouseup', -3, 0);
    expect(useDrawStore.getState().vertexEdit?.geometry).toEqual({
      type: 'LineString',
      coordinates: [at(-50, -50), corner, at(-50, 50)],
    });
    expect(fake.points('draw-snap-point')).toEqual([]);
  });
});
