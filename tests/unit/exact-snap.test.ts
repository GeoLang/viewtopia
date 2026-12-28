import type { Viewer } from 'cesium';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const cesium = vi.hoisted(() => ({
  Cesium3DTileFeature: class {
    constructor(
      readonly tileset: object,
      readonly id: string,
    ) {}
    getProperty() {
      return this.id;
    }
  },
}));

vi.mock('cesium', () => ({
  ...cesium,
  Cartesian2: class {},
  Cartographic: { fromCartesian: ({ lon, lat, height }: Record<string, number>) => ({ longitude: lon, latitude: lat, height }) },
  Math: { toDegrees: (value: number) => value },
  IonSnapGeometryType: { SEGMENT: 2, SURFACE: 5 },
  IonSnapHeat: { NOT_IN_RANGE: 1, IN_RANGE: 2 },
  IonSnapMode: { NEAREST: 1, NEAREST_KEYPOINT: 2, CENTER: 8 },
}));

const snapToElement = vi.hoisted(() => vi.fn());
vi.mock('../../src/features/elements/elementService', () => ({ snapToElement }));
vi.mock('../../src/hooks/useToolClicksCesium', () => ({ cartToLngLat: () => [1, 2] }));

import { exactMeasureClicks, locateExactly } from '../../src/viewer/exactSnap';
import { useMeasureStore } from '../../src/store/measure';
import { useTiles3dLayerStore } from '../../src/store/tiles3dLayers';

const tileset = {};
const wall = new cesium.Cesium3DTileFeature(tileset, '2O2Fr$t4X7Zf8NOew3FLOH');
let hit: { object: unknown; position: object; isEdge: boolean } | undefined;

const viewer = {
  entities: { getById: () => undefined },
  scene: { snap: () => hit, camera: 'the camera', canvas: { clientWidth: 800, clientHeight: 600 } },
} as unknown as Viewer;

const at = (lon: number) => ({ lon, lat: 46, height: 12 });
const pendingLongitudes = () => useMeasureStore.getState().pending.map(([longitude]) => longitude);

beforeEach(() => {
  snapToElement.mockReset();
  hit = { object: wall, position: at(7), isEdge: false };
  useMeasureStore.setState({ mode: 'distance', pending: [], results: [], snapTarget: 'corner', snapRefusal: null });
  useTiles3dLayerStore.setState({
    layers: [{ id: 'office', name: 'office.ifc', url: '/tiles/v1/assets/office-uuid/tileset.json', visible: true }],
    loaded: { office: tileset } as never,
  });
});

describe('a measurement from exact geometry', () => {
  it('asks once per click for the corner of the clicked element and keeps the height', async () => {
    snapToElement.mockResolvedValue({ snapPoint: at(7.5), heat: 2, geometryType: 2 });

    expect(locateExactly(viewer, 10, 20)).toBeNull();
    await vi.waitFor(() => expect(useMeasureStore.getState().pending).toEqual([[7.5, 46, 12]]));

    expect(snapToElement).toHaveBeenCalledTimes(1);
    expect(snapToElement).toHaveBeenCalledWith('office-uuid', {
      elementId: '2O2Fr%24t4X7Zf8NOew3FLOH',
      testPoint: at(7),
      camera: 'the camera',
      canvasWidth: 800,
      canvasHeight: 600,
      snapAperture: 25,
      snapMode: 2,
    });
  });

  it.each([
    ['corner', { snapPoint: at(9), heat: 1, geometryType: 2 }, 'No corner'],
    ['edge', { snapPoint: at(9), heat: 1, geometryType: 5 }, 'No edge'],
    ['centre', undefined, 'no circle or flat face'],
  ] as const)('adds no point and says so when there is no %s there', async (target, answer, reason) => {
    useMeasureStore.setState({ snapTarget: target });
    snapToElement.mockResolvedValue(answer);
    locateExactly(viewer, 10, 20);
    await vi.waitFor(() => expect(useMeasureStore.getState().snapRefusal).toContain(reason));
    expect(useMeasureStore.getState().pending).toEqual([]);
  });

  it('adds no point off the model, or on a model that is not on the server', () => {
    hit = undefined;
    locateExactly(viewer, 10, 20);
    expect(useMeasureStore.getState().snapRefusal).toContain('no element of a building model');

    useMeasureStore.setState({ snapRefusal: null });
    hit = { object: wall, position: at(7), isEdge: false };
    useTiles3dLayerStore.setState({ layers: [{ id: 'office', name: 'other', url: 'https://elsewhere.example/tileset.json', visible: true }] });
    locateExactly(viewer, 10, 20);
    expect(useMeasureStore.getState().snapRefusal).toContain('no element of a building model');
    expect(snapToElement).not.toHaveBeenCalled();
  });

  it('keeps the order of the clicks and finishes after the last answer', async () => {
    let answerFirst: (snap: object) => void = () => {};
    snapToElement
      .mockReturnValueOnce(new Promise((resolve) => { answerFirst = resolve; }))
      .mockResolvedValue({ snapPoint: at(8), heat: 2, geometryType: 2 });
    locateExactly(viewer, 10, 20);
    locateExactly(viewer, 30, 20);
    exactMeasureClicks.onDoubleClick();
    expect(pendingLongitudes()).toEqual([]);

    answerFirst({ snapPoint: at(7), heat: 2, geometryType: 2 });
    await vi.waitFor(() => expect(useMeasureStore.getState().results).toHaveLength(1));
    expect(useMeasureStore.getState().results[0].points.map(([longitude]) => longitude)).toEqual([7, 8]);
  });

  it('leaves the edge on the screen as it was', () => {
    useMeasureStore.setState({ snapTarget: 'drawn' });
    expect(locateExactly(viewer, 10, 20)).toEqual([7, 46, 12]);
    expect(snapToElement).not.toHaveBeenCalled();
  });
});
