import {
  CesiumTerrainProvider,
  EllipsoidTerrainProvider,
  type TerrainProvider,
  type Viewer,
} from 'cesium';
import { ASSET_ID_PATTERN, readTileKey, withTileKey } from '../../lib/tiletopiaAssets';

export const TERRAIN_BUNDLE_LIST_URL = '/tiles/v1/terrain/bundles';

// cesium's fromUrl appends layer.json, so the trailing slash is what keeps it inside the bundle
export const terrainBundleUrl = (name: string) => `${TERRAIN_BUNDLE_LIST_URL}/${name}/`;

async function checkLayerJson(url: string): Promise<void> {
  const [directory, query] = url.split('?');
  const layerJsonAddress = `${directory}layer.json`;
  const layerJsonUrl = query ? `${layerJsonAddress}?${query}` : layerJsonAddress;
  // tiletopia's max-age of 300 on layer.json keeps a deleted bundle at 200 in the browser cache
  const response = await fetch(layerJsonUrl, { cache: 'no-cache' });
  // cesium's fromUrl reads a 404 on layer.json as a heightmap tileset with no metadata and resolves
  if (!response.ok) {
    // tiletopia answers its refusals as plain text and nginx answers its errors as an html page
    const isPlainText = response.headers.get('content-type')?.startsWith('text/plain');
    const reason = isPlainText ? (await response.text()).trim() : '';
    throw new Error(reason || `${layerJsonAddress} answered HTTP ${response.status}`);
  }
  // servers of a single page app answer an unknown path with their html page
  await response.json();
}

export async function terrainProviderFromLayerJson(url: string): Promise<CesiumTerrainProvider> {
  await checkLayerJson(url);
  return CesiumTerrainProvider.fromUrl(url);
}

export const PLATFORM_TERRAIN_URL = '/tiles/v1/terrain/';

export const checkPlatformTerrain = () => checkLayerJson(PLATFORM_TERRAIN_URL);

const bundleNameOfProvider = new WeakMap<TerrainProvider, string>();

export async function terrainBundleProvider(name: string): Promise<CesiumTerrainProvider> {
  // a bundle named after an asset is that asset's terrain, and opens with its key
  const tileKey = ASSET_ID_PATTERN.test(name) ? await readTileKey(name) : null;
  const url = terrainBundleUrl(name);
  const provider = await terrainProviderFromLayerJson(tileKey ? withTileKey(url, tileKey) : url);
  bundleNameOfProvider.set(provider, name);
  return provider;
}

export async function setTerrainBundle(viewer: Viewer, name: string): Promise<void> {
  try {
    viewer.terrainProvider = await terrainBundleProvider(name);
  } catch (failure) {
    // cesium's rejections carry the inner error on later lines, often as a bare "undefined"
    const message = (failure instanceof Error ? failure.message : String(failure)).split('\n')[0];
    throw new Error(`terrain ${name} did not load: ${message}`);
  }
}

export function showsTerrainBundle(viewer: Viewer, name: string): boolean {
  return bundleNameOfProvider.get(viewer.terrainProvider) === name;
}

export function removeTerrainBundle(viewer: Viewer, name: string): void {
  if (!showsTerrainBundle(viewer, name)) return;
  viewer.terrainProvider = new EllipsoidTerrainProvider();
}
