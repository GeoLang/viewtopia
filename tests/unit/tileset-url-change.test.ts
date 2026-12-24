import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Viewer } from 'cesium';
import { useTilesets3dCesium } from '../../src/hooks/useTilesets3dCesium';
import { useTiles3dLayerStore } from '../../src/store/tiles3dLayers';

const fromUrl = vi.hoisted(() => vi.fn());

vi.mock('cesium', async (importOriginal) => ({
  ...(await importOriginal<typeof import('cesium')>()),
  Cesium3DTileset: { fromUrl, loadJson: async () => ({ asset: { version: '1.1' } }) },
  CustomShader: class {},
}));

const layer = (key: string) => ({ id: 'a', name: 'a', url: `/tileset.json?tile_key=${key}`, visible: true });

const drawn: { url: string }[] = [];
const viewerRef = {
  current: {
    isDestroyed: () => false,
    scene: {
      primitives: {
        add: (tileset: { url: string }) => drawn.push(tileset),
        remove: (tileset: { url: string }) => drawn.splice(drawn.indexOf(tileset), 1),
      },
    },
  } as unknown as Viewer,
};

const drawnUrls = () => drawn.map((tileset) => tileset.url);

beforeEach(() => {
  drawn.length = 0;
  useTiles3dLayerStore.setState({ layers: [layer('old')], loaded: {} });
});

it('draws the tileset again from the new url when the key of its asset is replaced', async () => {
  fromUrl.mockImplementation(async (url: string) => ({ url, destroy: vi.fn() }));
  renderHook(() => useTilesets3dCesium(viewerRef));
  await waitFor(() => expect(drawnUrls()).toEqual([layer('old').url]));

  act(() => useTiles3dLayerStore.getState().putLayer(layer('new')));
  await waitFor(() => expect(drawnUrls()).toEqual([layer('new').url]));
});

it('drops a load that ends after the key was replaced', async () => {
  const finish = new Map<string, () => void>();
  const destroyed: string[] = [];
  fromUrl.mockImplementation(
    (url: string) =>
      new Promise((resolve) => {
        finish.set(url, () => resolve({ url, destroy: () => destroyed.push(url) }));
      }),
  );
  renderHook(() => useTilesets3dCesium(viewerRef));
  act(() => useTiles3dLayerStore.getState().putLayer(layer('new')));
  await waitFor(() => expect(finish.size).toBe(2));
  await act(async () => finish.get(layer('new').url)?.());
  await act(async () => finish.get(layer('old').url)?.());

  expect(drawnUrls()).toEqual([layer('new').url]);
  expect(destroyed).toEqual([layer('old').url]);
});

const startLoad = async () => {
  const destroy = vi.fn();
  let finish = () => {};
  fromUrl.mockImplementation(
    (url: string) =>
      new Promise((resolve) => {
        finish = () => resolve({ url, destroy });
      }),
  );
  fromUrl.mockClear();
  renderHook(() => useTilesets3dCesium(viewerRef));
  await waitFor(() => expect(fromUrl).toHaveBeenCalled());
  return { destroy, finish: () => act(async () => finish()) };
};

it('draws nothing for a layer removed while its tileset.json loads', async () => {
  const { destroy, finish } = await startLoad();
  act(() => useTiles3dLayerStore.getState().removeLayer('a'));
  await finish();

  expect(drawn).toEqual([]);
  expect(destroy).toHaveBeenCalledOnce();
  expect(useTiles3dLayerStore.getState().loaded).toEqual({});
});

it('draws hidden a layer that was hidden while its tileset.json loads', async () => {
  const { finish } = await startLoad();
  act(() => useTiles3dLayerStore.getState().setLayerVisible('a', false));
  await finish();

  expect(drawn).toMatchObject([{ show: false }]);
});
