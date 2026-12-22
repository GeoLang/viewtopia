import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../src/features/auth/store';
import { addOgcService } from '../../src/features/dataSources/ogcService';
import { tiletopiaAssetId } from '../../src/features/elements/store';
import { terrainBundleProvider } from '../../src/features/terrain/bundles';
import { assetUrlWithTileKey, withTileKey } from '../../src/lib/tiletopiaAssets';
import { useOgcLayerStore } from '../../src/store/ogcLayers';
import { CesiumTerrainProvider } from 'cesium';

const ASSET_ID = '0b9c6d3e-4f1a-4c2b-9e8d-7a6b5c4d3e2f';
const ASSET_URL = `/tiles/v1/assets/${ASSET_ID}`;
const TILE_KEY = '00112233445566778899aabbccddeeff';
const fetchMock = vi.fn();

beforeEach(() => {
  useAuthStore.setState({ token: 'jwt-token' } as never);
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => Response.json({ id: ASSET_ID, tile_key: TILE_KEY }));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  useAuthStore.setState({ token: null } as never);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('withTileKey', () => {
  it('keeps the braces and the other parameters, and replaces an old key', () => {
    expect(withTileKey('/imagery/{z}/{x}/{y}.png', 'new')).toBe('/imagery/{z}/{x}/{y}.png?tile_key=new');
    expect(withTileKey('/t?tile_key=old&v=2', 'new')).toBe('/t?v=2&tile_key=new');
  });

  it('leaves the asset id of a tileset url readable', () => {
    expect(tiletopiaAssetId(withTileKey(`${ASSET_URL}/tileset.json`, TILE_KEY))).toBe(ASSET_ID);
  });
});

describe('assetUrlWithTileKey', () => {
  it('reads the key with the session and adds it to every form an asset url takes', async () => {
    for (const url of [
      `${ASSET_URL}/tileset.json`,
      `${window.location.origin}${ASSET_URL}/imagery/{z}/{x}/{y}.png`,
      `${window.location.origin}/api/v1/assets/${ASSET_ID}/imagery/{TileMatrix}/{TileCol}/{TileRow}.png`,
    ]) {
      expect(await assetUrlWithTileKey(url)).toBe(`${url}?tile_key=${TILE_KEY}`);
      expect(fetchMock).toHaveBeenLastCalledWith(ASSET_URL, {
        headers: { Authorization: 'Bearer jwt-token' },
      });
    }
  });

  it('asks nothing for another server, a keyed url or a signed-out viewer', async () => {
    const keyed = `${ASSET_URL}/tileset.json?tile_key=already`;
    const elsewhere = `https://elsewhere.example${ASSET_URL}/tileset.json`;
    expect(await assetUrlWithTileKey(keyed)).toBe(keyed);
    expect(await assetUrlWithTileKey(elsewhere)).toBe(elsewhere);
    useAuthStore.setState({ token: null } as never);
    expect(await assetUrlWithTileKey(`${ASSET_URL}/tileset.json`)).toBe(`${ASSET_URL}/tileset.json`);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('leaves the url of another user\'s asset alone and fails on a server error', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
    expect(await assetUrlWithTileKey(`${ASSET_URL}/tileset.json`)).toBe(`${ASSET_URL}/tileset.json`);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));
    await expect(assetUrlWithTileKey(`${ASSET_URL}/tileset.json`)).rejects.toThrow('HTTP 500');
  });
});

it('adds hosted imagery named by its path with the key in the layer', async () => {
  useOgcLayerStore.setState({ layers: [] });
  await addOgcService('Ortho', `${ASSET_URL}/imagery/{z}/{x}/{y}.png`, 'xyz');
  expect(useOgcLayerStore.getState().layers[0].url).toBe(
    `${ASSET_URL}/imagery/{z}/{x}/{y}.png?tile_key=${TILE_KEY}`,
  );
});

it('opens the terrain of an asset with its key and never names the key in an error', async () => {
  const fromUrl = vi.spyOn(CesiumTerrainProvider, 'fromUrl').mockResolvedValue({} as never);
  const bundle = `/tiles/v1/terrain/bundles/${ASSET_ID}/`;
  await terrainBundleProvider(ASSET_ID);
  expect(fetchMock).toHaveBeenLastCalledWith(`${bundle}layer.json?tile_key=${TILE_KEY}`, {
    cache: 'no-cache',
  });
  expect(fromUrl).toHaveBeenCalledWith(`${bundle}?tile_key=${TILE_KEY}`);

  fetchMock.mockImplementation(async (url: string) =>
    url.includes('layer.json') ? new Response(null, { status: 404 }) : Response.json({ tile_key: TILE_KEY }),
  );
  await expect(terrainBundleProvider(ASSET_ID)).rejects.toThrow(
    new Error(`${bundle}layer.json answered HTTP 404`),
  );
});
