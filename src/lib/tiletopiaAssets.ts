import type { LayerBounds } from '../hooks/agentLayerBounds';
import { authHeaders, noticeRefusal } from './apiAuth';

const ASSETS_URL = '/tiles/v1/assets';
export const TILE_KEY_PARAMETER = 'tile_key';
const ASSET_TILE_PATH = /^\/(?:tiles|api)\/v1\/assets\/([^/]+)\//;
const ASSET_IMAGERY_TILES = /(\/v1\/assets\/[^/]+\/imagery\/)\{z\}\/\{x\}\/\{y\}\.png/;
const UNAUTHORIZED = 401;
const NOT_FOUND = 404;

export const ASSET_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const IMAGERY_TILE_PATH = /^\/(?:tiles|api)\/v1\/assets\/([^/]+)\/imagery\//;
const MODEL_PATH = /^\/(?:tiles|api)\/v1\/assets\/([^/]+)\/tileset\.json$/;

function assetIn(url: string, path: RegExp): string | null {
  const { origin, pathname } = new URL(url, window.location.origin);
  return origin === window.location.origin ? (path.exec(pathname)?.[1] ?? null) : null;
}

export const imageryAssetIn = (url: string) => assetIn(url, IMAGERY_TILE_PATH);

export const modelAssetIn = (url: string) => assetIn(url, MODEL_PATH);

export const imageryTiles = (assetId: string) => `${ASSETS_URL}/${assetId}/imagery/{z}/{x}/{y}.png`;

export const modelTileset = (assetId: string) => `${ASSETS_URL}/${assetId}/tileset.json`;

export function withTileKey(url: string, tileKey: string): string {
  // URL would percent-encode the {z}/{x}/{y} braces of a tile template
  const [address, query = ''] = url.split('?');
  const others = query
    .split('&')
    .filter((pair) => pair !== '' && !pair.startsWith(`${TILE_KEY_PARAMETER}=`));
  return `${address}?${[...others, `${TILE_KEY_PARAMETER}=${tileKey}`].join('&')}`;
}

export function tileKeyIn(url: string): string | undefined {
  return new URL(url, window.location.origin).searchParams.get(TILE_KEY_PARAMETER) ?? undefined;
}

export async function readTileKey(assetId: string): Promise<string | null> {
  const headers = authHeaders();
  if (!headers.Authorization) return null;
  const response = await fetch(`${ASSETS_URL}/${encodeURIComponent(assetId)}`, { headers });
  noticeRefusal(response.status);
  if (response.status === UNAUTHORIZED || response.status === NOT_FOUND) return null;
  if (!response.ok) {
    throw new Error(`the tile key of asset ${assetId} could not be read (HTTP ${response.status})`);
  }
  const { tile_key: tileKey } = (await response.json()) as { tile_key?: unknown };
  if (typeof tileKey !== 'string') throw new Error(`asset ${assetId} answered with no tile key`);
  return tileKey;
}

export interface ReadyAsset {
  id: string;
  name: string;
  assetType: string;
  isPublic: boolean;
}

export async function listReadyAssets(): Promise<ReadyAsset[]> {
  const response = await fetch(ASSETS_URL, { headers: authHeaders() });
  noticeRefusal(response.status);
  if (!response.ok) throw new Error(`the list of assets could not be read (HTTP ${response.status})`);
  const assets = (await response.json()) as { id: string; name: string; asset_type: string; status: string; public: boolean }[];
  return assets
    .filter((asset) => asset.status === 'ready')
    .map(({ id, name, asset_type: assetType, public: isPublic }) => ({ id, name, assetType, isPublic }));
}

export async function assetUrlWithTileKey(url: string): Promise<string> {
  const resolved = new URL(url, window.location.origin);
  const assetId =
    resolved.origin === window.location.origin
      ? ASSET_TILE_PATH.exec(resolved.pathname)?.[1]
      : undefined;
  if (!assetId || resolved.searchParams.has(TILE_KEY_PARAMETER)) return url;
  const tileKey = await readTileKey(decodeURIComponent(assetId));
  return tileKey === null ? url : withTileKey(url, tileKey);
}

export async function makeAssetPublic(assetId: string): Promise<void> {
  const response = await fetch(`${ASSETS_URL}/${encodeURIComponent(assetId)}`, {
    method: 'PATCH',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ public: true }),
  });
  noticeRefusal(response.status);
  if (response.status === NOT_FOUND) throw new Error('Only the owner of the asset can make it public.');
  if (!response.ok) throw new Error(`the asset was not made public (HTTP ${response.status})`);
}

export function isAssetImagery(tilesUrl: string): boolean {
  return ASSET_IMAGERY_TILES.test(tilesUrl);
}

export async function readAssetImageryBounds(tilesUrl: string): Promise<LayerBounds> {
  const response = await fetch(tilesUrl.replace(ASSET_IMAGERY_TILES, '$1tilejson.json'));
  if (!response.ok) throw new Error(`the extent of the layer could not be read (HTTP ${response.status})`);
  const { bounds } = (await response.json()) as { bounds: LayerBounds };
  return bounds;
}
