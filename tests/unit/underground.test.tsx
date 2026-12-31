import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { MantineProvider } from '@mantine/core';
import { act, fireEvent, render, screen } from '@testing-library/react';

// the WebGL tileset stays out, and the rest of cesium is real
vi.mock('cesium', async (importOriginal) => ({
  ...(await importOriginal<typeof import('cesium')>()),
  Cesium3DTileset: class {},
}));

import { Cartesian3, Cartographic, Cesium3DTileset, Ray, type Cartesian2 } from 'cesium';
import { enterBimMode, leaveBimMode } from '../../src/features/bim/bimMode';
import { UNDERGROUND_OFF, useUndergroundStore } from '../../src/features/scene/underground';
import { UndergroundView } from '../../src/features/scene/UndergroundView';
import { endWalk, GLOBE_WALK_OFF, standOnGround, useGlobeWalkStore, walkOnGround } from '../../src/features/walk/globeWalk';
import { overrideGroundSettings, restoreGroundSettings } from '../../src/viewer/groundSettings';
import { asTileset, asViewer, fakeBimTileset, fakeBimViewer } from './stubs/fakeBimViewer';

const GROUND_HEIGHT = 100;
const TUNNEL_FLOOR_HEIGHT = 80;
const EYE_HEIGHT = 1.6;
const LAYER = { layerId: 'a1b2', name: 'tunnel.ifc', assetId: 'a1b2' };

function fakeGlobeViewer() {
  const viewer = fakeBimViewer();
  const frameListeners = new Set<() => void>();
  const isBelow = () => Cartographic.fromCartesian(viewer.camera.positionWC).height < GROUND_HEIGHT;
  Object.defineProperty(viewer.scene, 'cameraUnderground', { get: isBelow });
  Object.defineProperty(viewer.camera, 'positionCartographic', {
    get: () => Cartographic.fromCartesian(viewer.camera.positionWC),
  });
  const translucency = {
    enabled: false,
    frontFaceAlphaByDistance: undefined as { near: number; nearValue: number; far: number; farValue: number } | undefined,
  };
  const flyTo = vi.fn();
  Object.assign(viewer.camera, {
    flyTo,
    directionWC: new Cartesian3(0, 1, 0),
    upWC: new Cartesian3(0, 0, 1),
    getPickRay: () => new Ray(),
  });
  Object.assign(viewer.scene, {
    postRender: {
      addEventListener: (listener: () => void) => frameListeners.add(listener),
      removeEventListener: (listener: () => void) => frameListeners.delete(listener),
    },
  });
  Object.assign(viewer.scene.globe, {
    depthTestAgainstTerrain: false,
    show: true,
    translucency,
    getHeight: () => GROUND_HEIGHT,
    pick: () => Cartesian3.fromDegrees(8, 50, GROUND_HEIGHT),
  });
  viewer.scene.drillPickFromRay.mockReturnValue([]);
  return { viewer, translucency, flyTo, frameListeners };
}

let globe: ReturnType<typeof fakeGlobeViewer>;

const settings = () => ({
  depthTest: globe.viewer.scene.globe.depthTestAgainstTerrain,
  collision: globe.viewer.scene.screenSpaceCameraController.enableCollisionDetection,
});
const drawFrame = () =>
  act(() => {
    for (const listener of globe.frameListeners) listener();
  });
const moveTo = (height: number) => {
  globe.viewer.camera.positionWC = Cartesian3.fromDegrees(8, 50, height);
  drawFrame();
};
const setUnderground = (state: Partial<typeof UNDERGROUND_OFF>) => act(() => useUndergroundStore.setState(state));

const SWITCHES = {
  underground: { on: () => setUnderground({ on: true }), off: () => setUnderground({ on: false }) },
  walk: {
    on: () => act(() => standOnGround(asViewer(globe.viewer), { x: 1, y: 1 } as Cartesian2)),
    off: () => act(endWalk),
  },
  bim: {
    on: () =>
      act(() =>
        enterBimMode({
          viewer: asViewer(globe.viewer),
          tileset: asTileset(fakeBimTileset()),
          model: LAYER as Parameters<typeof enterBimMode>[0]['model'],
          navigation: 'orbit',
        }),
      ),
    off: () => act(leaveBimMode),
  },
  buildings: {
    on: () => overrideGroundSettings(asViewer(globe.viewer), 'buildings', { depthTestAgainstTerrain: true }),
    off: () => restoreGroundSettings(asViewer(globe.viewer), 'buildings'),
  },
};
type Feature = keyof typeof SWITCHES;

const WHILE_ON: Record<Feature, Partial<ReturnType<typeof settings>>> = {
  buildings: { depthTest: true },
  underground: { depthTest: true, collision: false },
  walk: { depthTest: true, collision: false },
  bim: { depthTest: false, collision: false },
};
const STRONGEST_LAST: Feature[] = ['buildings', 'underground', 'walk', 'bim'];

// every order of the switches in which a feature is on before it is off
function orders(features: Feature[]): string[][] {
  const extend = (order: string[], left: string[]): string[][] =>
    left.length === 0
      ? [order]
      : left
          .filter((step) => step.endsWith('on') || order.includes(step.replace('off', 'on')))
          .flatMap((step) => extend([...order, step], left.filter((other) => other !== step)));
  return extend([], features.flatMap((feature) => [`${feature} on`, `${feature} off`]));
}

beforeEach(() => {
  globe = fakeGlobeViewer();
  useUndergroundStore.setState(UNDERGROUND_OFF);
  useGlobeWalkStore.setState(GLOBE_WALK_OFF);
  globe.viewer.camera.positionWC = Cartesian3.fromDegrees(8, 50, 900);
  render(
    <MantineProvider env="test">
      <UndergroundView viewer={asViewer(globe.viewer)} />
    </MantineProvider>,
  );
});

afterEach(() => {
  leaveBimMode();
  endWalk();
});

describe('the ground settings', () => {
  it.each([...orders(['underground', 'walk', 'buildings']), ...orders(['underground', 'bim', 'buildings'])])(
    'come back after %s, %s, %s, %s, %s, %s',
    (...order) => {
      const before = settings();
      const on = new Set<Feature>();
      for (const step of order) {
        const [feature, state] = step.split(' ') as [Feature, 'on' | 'off'];
        SWITCHES[feature][state]();
        if (state === 'on') on.add(feature);
        else on.delete(feature);
        const expected = STRONGEST_LAST.filter((name) => on.has(name)).map((name) => WHILE_ON[name]);
        expect(settings(), step).toEqual(Object.assign({}, before, ...expected));
      }
      expect(settings()).toEqual(before);
    },
  );
});

describe('the see-through ground', () => {
  it('has one opacity everywhere, or fades out away from the camera', () => {
    setUnderground({ on: true, transparency: 0.75 });
    expect(globe.translucency).toMatchObject({
      enabled: true,
      frontFaceAlphaByDistance: { nearValue: 0.25, farValue: 0.25 },
    });

    setUnderground({ area: 'near', nearMetres: 200 });
    expect(globe.translucency.frontFaceAlphaByDistance).toMatchObject({ near: 200, nearValue: 0.25, far: 300, farValue: 1 });

    setUnderground({ on: false });
    expect(globe.translucency.enabled).toBe(false);
  });
});

describe('the way back to the surface', () => {
  const badge = () => screen.queryByTestId('underground-badge');
  const landingHeight = () => Cartographic.fromCartesian(globe.flyTo.mock.lastCall?.[0].destination).height;

  it('is offered below the ground only, with the depth', () => {
    setUnderground({ on: true });
    drawFrame();
    expect(badge()).toBeNull();

    moveTo(GROUND_HEIGHT - 38);
    expect(screen.getByTestId('underground-depth')).toHaveTextContent('38 m below the surface');
    fireEvent.click(screen.getByRole('button', { name: 'Return to the surface' }));
    expect(landingHeight()).toBeGreaterThan(GROUND_HEIGHT);

    moveTo(GROUND_HEIGHT + 200);
    expect(badge()).toBeNull();
  });

  it('is taken when the ground is closed over the camera', () => {
    setUnderground({ on: true });
    moveTo(GROUND_HEIGHT - 5);
    setUnderground({ on: false });
    expect(landingHeight()).toBeGreaterThan(GROUND_HEIGHT);
    expect(badge()).toBeNull();
  });

  it('is not taken while the ground above the camera is not loaded', () => {
    setUnderground({ on: true });
    moveTo(GROUND_HEIGHT - 5);
    Object.assign(globe.viewer.scene.globe, { getHeight: () => undefined });
    setUnderground({ on: false });
    expect(globe.flyTo).not.toHaveBeenCalled();
    expect(globe.translucency.enabled).toBe(false);
  });

  it('is not taken from a person in a basement in BIM mode', () => {
    setUnderground({ on: true });
    SWITCHES.bim.on();
    moveTo(GROUND_HEIGHT - 5);
    expect(badge()).toBeNull();
    setUnderground({ on: false });
    expect(globe.flyTo).not.toHaveBeenCalled();
  });
});

it('a person who clicks a tunnel floor stays in the tunnel while walking', () => {
  const tileset = new Cesium3DTileset({});
  const floorAt = ({ x, y }: { x: number; y: number }) =>
    Cartesian3.fromDegrees(8 + x * 1e-6, 50 + y * 1e-6, TUNNEL_FLOOR_HEIGHT);
  const { scene } = globe.viewer;
  scene.pick.mockReturnValue({ primitive: tileset });
  scene.pickPosition.mockImplementation(floorAt);
  scene.drillPickFromRay.mockReturnValue([{ object: { primitive: tileset }, position: floorAt({ x: 1, y: 1 }) }]);
  SWITCHES.walk.on();

  act(() => walkOnGround({ pressedKeys: new Set(['KeyW']), shiftPressed: false, seconds: 0.1 }));

  const { height } = Cartographic.fromCartesian(globe.viewer.camera.positionWC);
  expect(height).toBeCloseTo(TUNNEL_FLOOR_HEIGHT + EYE_HEIGHT, 3);
});
