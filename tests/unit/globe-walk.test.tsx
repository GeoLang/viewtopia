import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { MantineProvider } from '@mantine/core';
import { act, fireEvent, render, screen } from '@testing-library/react';

interface FakeHandler {
  actions: Map<string, (event: unknown) => void>;
  destroyed: boolean;
}

const createdHandlers = vi.hoisted(() => [] as FakeHandler[]);

// the canvas event source and the WebGL tileset stay out, and the rest of cesium is real
vi.mock('cesium', async (importOriginal) => {
  const real = await importOriginal<typeof import('cesium')>();
  class Cesium3DTileset {}
  class ScreenSpaceEventHandler implements FakeHandler {
    actions = new Map<string, (event: unknown) => void>();
    destroyed = false;
    constructor() {
      createdHandlers.push(this);
    }
    setInputAction(action: (event: unknown) => void, type: number, modifier?: number) {
      this.actions.set(`${type}/${modifier}`, action);
    }
    destroy() {
      this.destroyed = true;
    }
  }
  return { ...real, ScreenSpaceEventHandler, Cesium3DTileset };
});

import {
  Cartesian3,
  Cartographic,
  Cesium3DTileset,
  EllipsoidGeodesic,
  KeyboardEventModifier,
  Math as CesiumMath,
  Ray,
  ScreenSpaceEventType,
} from 'cesium';
import { WalkOnGlobe } from '../../src/features/walk/WalkOnGlobe';
import { GLOBE_WALK_OFF, useGlobeWalkStore } from '../../src/features/walk/globeWalk';
import { useAppStore } from '../../src/store/app';
import { setActiveCesiumViewer } from '../../src/viewer/registry';
import { eastNorthStep } from '../../src/viewer/walkControls';
import { asViewer, fakeBimViewer } from './stubs/fakeBimViewer';

const EYE_HEIGHT = 1.6;
const TICK_MILLISECONDS = 50;
const START = { longitude: 8.68, latitude: 50.11 };
const CLICK = { x: 40, y: 60 };
const VIEW_FROM_ABOVE = Cartesian3.fromDegrees(8.7, 50.1, 900);

function fakeViewer() {
  const viewer = fakeBimViewer();
  viewer.camera.positionWC = VIEW_FROM_ABOVE;
  Object.assign(viewer.camera, {
    directionWC: new Cartesian3(0, 1, 0),
    upWC: new Cartesian3(0, 0, 1),
    getPickRay: () => new Ray(),
  });
  return Object.assign(viewer, {
    scene: Object.assign(viewer.scene, {
      globe: {
        show: true,
        depthTestAgainstTerrain: false,
        getHeight: vi.fn((_: Cartographic): number | undefined => 100),
        pick: vi.fn((): Cartesian3 | undefined => Cartesian3.fromDegrees(START.longitude, START.latitude, 100)),
      },
    }),
  });
}

let viewer: ReturnType<typeof fakeViewer>;
let clock: MockInstance<() => number>;
let time: number;

function tick(count: number) {
  for (let index = 0; index < count; index += 1) {
    time += TICK_MILLISECONDS;
    clock.mockReturnValue(time);
    act(() => {
      for (const listener of viewer.tickListeners) listener();
    });
  }
}

const mouse = (type: ScreenSpaceEventType, event: unknown, modifier?: KeyboardEventModifier) => {
  const handler = createdHandlers.find((created) => !created.destroyed);
  act(() => handler?.actions.get(`${type}/${modifier}`)?.(event));
};
const click = () => mouse(ScreenSpaceEventType.LEFT_CLICK, { position: CLICK });
const key = (type: 'keydown' | 'keyup', init: KeyboardEventInit, target: EventTarget = document.body) =>
  act(() => {
    target.dispatchEvent(new KeyboardEvent(type, { bubbles: true, ...init }));
  });
const camera = () => Cartographic.fromCartesian(viewer.camera.positionWC);
const metresFromStart = () =>
  new EllipsoidGeodesic(Cartographic.fromDegrees(START.longitude, START.latitude), camera()).surfaceDistance;

// a tileset surface that a ray from above it hits
function tilesetSurfaceAt(height: number) {
  viewer.scene.drillPickFromRay.mockImplementation((ray: Ray) => {
    const from = Cartographic.fromCartesian(ray.origin);
    if (from.height < height) return [];
    return [
      { object: { primitive: { name: 'a pin' } }, position: ray.origin },
      { object: { primitive: new Cesium3DTileset({}) }, position: Cartesian3.fromRadians(from.longitude, from.latitude, height) },
    ];
  });
}

async function openWalk() {
  const rendered = render(<MantineProvider env="test"><WalkOnGlobe /></MantineProvider>);
  await vi.waitFor(() => expect(viewer.tickListeners.size).toBe(1));
  return rendered;
}

beforeEach(() => {
  createdHandlers.length = 0;
  time = 1000;
  clock = vi.spyOn(performance, 'now').mockReturnValue(time);
  viewer = fakeViewer();
  viewer.scene.drillPickFromRay.mockReturnValue([]);
  setActiveCesiumViewer(asViewer(viewer));
  useGlobeWalkStore.setState(GLOBE_WALK_OFF);
  useAppStore.setState({ renderer: 'cesium', activeTab: 'globe', activePanel: 'walk' });
});

afterEach(() => {
  setActiveCesiumViewer(null);
  clock.mockRestore();
});

describe('one step', () => {
  const step = (keys: string[], headingDegrees: number) => {
    const { x, y } = eastNorthStep(new Set(keys), CesiumMath.toRadians(headingDegrees), 3);
    return [x, y].map((metres) => Number(metres.toFixed(6)) + 0);
  };

  it.each([
    [['KeyW'], 0, [0, 3]],
    [['ArrowUp'], 90, [3, 0]],
    [['KeyS'], 90, [-3, 0]],
    [['KeyD'], 0, [3, 0]],
    [['ArrowLeft'], 180, [3, 0]],
    [['KeyW', 'KeyS'], 0, [0, 0]],
    [[], 0, [0, 0]],
  ])('%j at heading %i moves %j metres east and north', (keys, heading, expected) => {
    expect(step(keys as string[], heading as number)).toEqual(expected);
  });

  it('is as long on a diagonal as straight ahead', () => {
    const [east, north] = step(['KeyW', 'KeyD'], 0);
    expect(east).toBeCloseTo(north, 6);
    expect(Math.hypot(east, north)).toBeCloseTo(3, 5);
  });
});

describe('walking on the globe', () => {
  it('leaves the camera alone until the ground is clicked, then stands at eye height', async () => {
    await openWalk();
    key('keydown', { code: 'KeyW' });
    tick(3);
    key('keyup', { code: 'KeyW' });
    expect(viewer.camera.positionWC).toBe(VIEW_FROM_ABOVE);
    expect(viewer.scene.screenSpaceCameraController.enableRotate).toBe(true);

    click();

    expect(camera().height).toBeCloseTo(100 + EYE_HEIGHT, 4);
    expect(metresFromStart()).toBeLessThan(0.001);
    expect(viewer.camera.pitch).toBe(0);
    expect(viewer.scene.screenSpaceCameraController.enableRotate).toBe(false);
    expect(viewer.scene.globe.depthTestAgainstTerrain).toBe(true);
    expect(screen.getByTestId('walk-hint')).toHaveTextContent('W A S D');
  });

  it('follows the terrain at 2 m/s, and at 6 m/s with Shift', async () => {
    await openWalk();
    click();
    viewer.scene.globe.getHeight.mockImplementation(
      ({ latitude }) => 100 + (CesiumMath.toDegrees(latitude) - START.latitude) * 1000,
    );
    key('keydown', { code: 'KeyW' });
    tick(20);

    expect(metresFromStart()).toBeCloseTo(2, 2);
    const climbed = (CesiumMath.toDegrees(camera().latitude) - START.latitude) * 1000;
    expect(climbed).toBeGreaterThan(0.01);
    expect(camera().height).toBeCloseTo(100 + climbed + EYE_HEIGHT, 4);

    key('keydown', { code: 'ShiftLeft', shiftKey: true });
    tick(20);
    expect(metresFromStart()).toBeCloseTo(8, 2);
  });

  it('stands on a tileset floor above the terrain, and on the terrain past its edge', async () => {
    await openWalk();
    click();
    key('keydown', { code: 'KeyW' });

    tilesetSurfaceAt(100.4);
    tick(1);
    expect(camera().height).toBeCloseTo(100.4 + EYE_HEIGHT, 4);

    tilesetSurfaceAt(90);
    tick(1);
    expect(camera().height).toBeCloseTo(100 + EYE_HEIGHT, 4);
  });

  it('walks under a roof that is above the eyes', async () => {
    await openWalk();
    click();
    tilesetSurfaceAt(104);
    key('keydown', { code: 'KeyW' });
    tick(1);
    expect(camera().height).toBeCloseTo(100 + EYE_HEIGHT, 4);
  });

  it('stays where it is while no ground is loaded, and off a hidden globe', async () => {
    await openWalk();
    click();
    const standing = viewer.camera.positionWC;
    viewer.scene.globe.getHeight.mockReturnValue(undefined);
    key('keydown', { code: 'KeyW' });
    tick(2);
    expect(viewer.camera.positionWC).toBe(standing);

    viewer.scene.globe.getHeight.mockReturnValue(5);
    viewer.scene.globe.show = false;
    tick(2);
    expect(viewer.camera.positionWC).toBe(standing);
  });

  it('moves up when finer terrain loads under a person who stands still', async () => {
    await openWalk();
    click();
    const { setView } = viewer.camera;
    setView.mockClear();
    tick(20);
    expect(setView).not.toHaveBeenCalled();

    viewer.scene.globe.getHeight.mockReturnValue(130);
    tick(20);
    expect(camera().height).toBeCloseTo(130 + EYE_HEIGHT, 4);
  });

  it('refuses a wall and the sky, with a reason', async () => {
    await openWalk();
    viewer.scene.globe.pick.mockReturnValue(undefined);
    click();
    expect(screen.getByTestId('walk-notice')).toHaveTextContent('There is no ground at that place.');

    const tileset = new Cesium3DTileset({});
    viewer.scene.pick.mockReturnValue({ primitive: tileset });
    viewer.scene.pickPosition.mockImplementation(({ x, y }: typeof CLICK) =>
      Cartesian3.fromDegrees(START.longitude + (x - CLICK.x) * 1e-6, START.latitude, 105 - (y - CLICK.y) * 0.1),
    );
    click();
    expect(screen.getByTestId('walk-notice')).toHaveTextContent('That is a wall or an edge.');
    expect(viewer.camera.positionWC).toBe(VIEW_FROM_ABOVE);
  });

  it('looks around with a drag, also while Shift is down', async () => {
    await openWalk();
    click();
    const drag = { startPosition: { x: 0, y: 0 }, endPosition: { x: 100, y: 50 } };
    mouse(ScreenSpaceEventType.LEFT_DOWN, { position: CLICK });
    mouse(ScreenSpaceEventType.MOUSE_MOVE, drag, KeyboardEventModifier.SHIFT);
    expect(viewer.camera.heading).toBeCloseTo(0.3);
    expect(viewer.camera.pitch).toBeCloseTo(-0.15);
  });

  it('ignores the keys of a text field, Escape included', async () => {
    await openWalk();
    click();
    const field = document.body.appendChild(document.createElement('textarea'));
    const standing = viewer.camera.positionWC;
    key('keydown', { code: 'KeyW', key: 'w' }, field);
    key('keydown', { code: 'Escape', key: 'Escape' }, field);
    tick(2);
    field.remove();
    expect(viewer.camera.positionWC).toBe(standing);
    expect(useAppStore.getState().activePanel).toBe('walk');
  });

  it.each([
    ['Escape', () => key('keydown', { key: 'Escape' })],
    ['the Leave button', () => fireEvent.click(screen.getByRole('button', { name: 'Leave' }))],
  ])('returns to the view and the settings from before with %s', async (_, leave) => {
    const controller = { ...viewer.scene.screenSpaceCameraController };
    const { near } = viewer.camera.frustum;
    const { unmount } = await openWalk();
    click();
    key('keydown', { code: 'KeyW' });
    tick(5);

    leave();

    expect(useAppStore.getState().activePanel).toBeNull();
    expect(viewer.camera.setView).toHaveBeenLastCalledWith({
      destination: VIEW_FROM_ABOVE,
      orientation: { direction: new Cartesian3(0, 1, 0), up: new Cartesian3(0, 0, 1) },
    });
    expect(viewer.scene.screenSpaceCameraController).toEqual(controller);
    expect(viewer.camera.frustum.near).toBe(near);
    expect(viewer.scene.globe.depthTestAgainstTerrain).toBe(false);
    unmount();
    expect(viewer.tickListeners.size).toBe(0);
    expect(createdHandlers.every((created) => created.destroyed)).toBe(true);
  });

  it('switches another renderer to the globe, and stops when the globe is left', async () => {
    useAppStore.setState({ renderer: 'maplibre', activeTab: 'map' });
    await openWalk();
    expect(useAppStore.getState()).toMatchObject({ renderer: 'cesium', activeTab: 'globe', activePanel: 'walk' });

    act(() => useAppStore.setState({ renderer: 'maplibre' }));
    expect(useAppStore.getState().activePanel).toBeNull();
  });
});
