import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Cartesian3, HeightReference, VoxelShapeType, type Viewer, type VoxelProvider } from 'cesium';
import { fullRangeStyle, usableVoxelStyle, voxelLegend, voxelShaderText } from '../../src/features/voxels/voxelStyle';
import { voxelCellRows } from '../../src/features/voxels/voxelPrimitive';
import { useTilesets3dCesium } from '../../src/hooks/useTilesets3dCesium';
import { useLayerLoadErrorStore } from '../../src/store/layerLoadErrors';
import { layersWithFeatures, useTiles3dLayerStore } from '../../src/store/tiles3dLayers';

const tilesetFromUrl = vi.hoisted(() => vi.fn());
const loadJson = vi.hoisted(() => vi.fn());
const voxelsFromUrl = vi.hoisted(() => vi.fn());

vi.mock('cesium', async (importOriginal) => ({
  ...(await importOriginal<typeof import('cesium')>()),
  Cesium3DTileset: { fromUrl: tilesetFromUrl, loadJson },
  Cesium3DTilesVoxelProvider: { fromUrl: voxelsFromUrl },
  CustomShader: class {
    fragmentShaderText: string;
    setUniform = vi.fn();
    constructor(options: { fragmentShaderText: string }) {
      this.fragmentShaderText = options.fragmentShaderText;
    }
  },
  VoxelPrimitive: class {
    provider: VoxelProvider;
    shape = 'ELLIPSOID';
    destroy = vi.fn();
    constructor(options: { provider: VoxelProvider }) {
      this.provider = options.provider;
    }
    get minBounds() {
      return this.provider.minBounds;
    }
  },
}));

const provider = (lowestHeight: number) =>
  ({
    names: ['temperature', 'salinity'],
    minimumValues: [[2], [30.5]],
    maximumValues: [[28], [37]],
    shape: VoxelShapeType.ELLIPSOID,
    minBounds: new Cartesian3(0, 0, lowestHeight),
  }) as unknown as VoxelProvider;

const OCEAN = { id: 'ocean', name: 'ocean.nc', url: '/ocean/tileset.json', visible: true };
const SALINITY = { variable: 'salinity', minimum: 34, maximum: 36, ramp: 'plasma' as const };

interface Drawn {
  show: boolean;
  depthTest: boolean;
  nearestSampling: boolean;
  customShader: { fragmentShaderText: string };
}
const drawn: Drawn[] = [];
const scene = {
  primitives: {
    add: (primitive: Drawn) => drawn.push(primitive),
    remove: (primitive: Drawn) => drawn.splice(drawn.indexOf(primitive), 1),
  },
};
const viewerRef = { current: { isDestroyed: () => false, scene } as unknown as Viewer };
const store = () => useTiles3dLayerStore.getState();

beforeEach(() => {
  drawn.length = 0;
  vi.clearAllMocks();
  loadJson.mockResolvedValue({ extensionsUsed: ['3DTILES_content_voxels'] });
  voxelsFromUrl.mockResolvedValue(provider(-5500));
  tilesetFromUrl.mockResolvedValue({ destroy: vi.fn() });
  useTiles3dLayerStore.setState({ layers: [OCEAN], loaded: {}, loadedVoxels: {} });
  useLayerLoadErrorStore.setState({ errors: {} } as never);
});

async function draw() {
  renderHook(() => useTilesets3dCesium(viewerRef));
  await waitFor(() => expect(drawn).toHaveLength(1));
  return drawn[0];
}

describe('a voxel tileset layer', () => {
  it('is drawn by a voxel primitive, over the globe when it reaches below the ground', async () => {
    const primitive = await draw();

    expect(tilesetFromUrl).not.toHaveBeenCalled();
    expect(primitive).toMatchObject({ show: true, depthTest: false, nearestSampling: true });
    expect(store().loadedVoxels.ocean).toBe(primitive);
    expect(layersWithFeatures(store())).toEqual([]);
  });

  it('stays behind the globe when all of it is above the ground', async () => {
    voxelsFromUrl.mockResolvedValue(provider(0));
    expect(await draw()).toMatchObject({ depthTest: true });
  });

  it('follows its style, visibility and removal', async () => {
    const primitive = await draw();
    expect(primitive.customShader.fragmentShaderText).toContain('fsInput.metadata.temperature');

    act(() => store().setVoxelStyle('ocean', SALINITY));
    expect(primitive.customShader.fragmentShaderText).toContain('value >= 34.0 && value <= 36.0');

    act(() => store().setLayerVisible('ocean', false));
    expect(primitive.show).toBe(false);

    act(() => store().removeLayer('ocean'));
    expect(drawn).toEqual([]);
    expect(store().loadedVoxels).toEqual({});
  });

  it('takes a style that was set while it loaded', async () => {
    renderHook(() => useTilesets3dCesium(viewerRef));
    act(() => store().setVoxelStyle('ocean', SALINITY));
    await waitFor(() => expect(drawn).toHaveLength(1));

    expect(drawn[0].customShader.fragmentShaderText).toContain('fsInput.metadata.salinity');
  });

  it('is refused on its row when a variable has no value range', async () => {
    voxelsFromUrl.mockResolvedValue({ ...provider(0), maximumValues: undefined });
    renderHook(() => useTilesets3dCesium(viewerRef));

    await waitFor(() =>
      expect(useLayerLoadErrorStore.getState().errors.ocean).toContain('no value range for temperature'),
    );
    expect(drawn).toEqual([]);
    expect(store().loadedVoxels).toEqual({});
  });

  it('shows the whole range in place of a style that is not numbers', () => {
    const fromPeer = { ...SALINITY, minimum: '34' as unknown as number };

    expect(usableVoxelStyle(fromPeer, provider(0))).toEqual(fullRangeStyle(provider(0)));
    expect(usableVoxelStyle(SALINITY, provider(0))).toBe(SALINITY);
  });

  it('says on its row that a saved variable is not in the grid', async () => {
    useTiles3dLayerStore.setState({ layers: [{ ...OCEAN, voxelStyle: { ...SALINITY, variable: 'oxygen' } }] });
    await draw();

    expect(useLayerLoadErrorStore.getState().errors.ocean).toContain('no variable oxygen');
  });
});

describe('a mesh or vector tileset layer', () => {
  it.each([
    ['3DTILES_content_gltf_vector', HeightReference.CLAMP_TO_TERRAIN],
    ['3DTILES_content_gltf', undefined],
  ])('with %s has the height reference %s', async (extension, heightReference) => {
    loadJson.mockResolvedValue({ extensionsUsed: [extension] });
    await draw();

    expect(voxelsFromUrl).not.toHaveBeenCalled();
    expect(tilesetFromUrl.mock.calls[0][1].heightReference).toBe(heightReference);
    expect(tilesetFromUrl.mock.calls[0][1].scene).toBe(heightReference === undefined ? undefined : scene);
  });
});

describe('the voxel shader', () => {
  it.each([
    [{ variable: 'x; } void main() {' }, 'no variable'],
    [{ minimum: '0; discard' }, 'two numbers'],
    [{ minimum: 40 }, 'above the highest'],
    [{ ramp: 'toString' }, 'no palette'],
  ])('refuses the style %o, which can come from a project file or a live map', (change, reason) => {
    expect(() => voxelShaderText({ ...SALINITY, ...change } as never, provider(0))).toThrow(reason);
  });

  it('divides by one for a grid that has a single value', () => {
    expect(voxelShaderText({ ...SALINITY, minimum: 35, maximum: 35 }, provider(0))).toContain('(value - 35.0) / 1.0');
  });
});

it('starts at the whole range of the first variable', () => {
  expect(fullRangeStyle(provider(0))).toMatchObject({ variable: 'temperature', minimum: 2, maximum: 28 });
});

it('labels the legend from the lowest to the highest value of the range', () => {
  expect(voxelLegend(SALINITY).map((entry) => entry.label)).toEqual(['34', '34.5', '35', '35.5', '36']);
});

it('shows a cell without the noise of 32 bit floats, and says where a cell has no value', () => {
  const values = { temperature: Float32Array.of(12.3), salinity: Float32Array.of(9.969209968386869e36) };
  const cell = {
    getNames: () => Object.keys(values),
    getProperty: (name: keyof typeof values) => values[name],
  };
  expect(voxelCellRows(cell as never)).toEqual([
    { id: 'temperature', value: '12.3' },
    { id: 'salinity', value: 'No value' },
  ]);
});
