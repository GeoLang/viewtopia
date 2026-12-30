import { BoundingSphere, Cartesian3 } from 'cesium';
import { withTileKey } from '../../lib/tiletopiaAssets';
import { loadedTileset, useTiles3dLayerStore, type Tiles3dLayer } from '../../store/tiles3dLayers';
import { getActiveCesiumViewer } from '../../viewer/registry';
import { jsonBody, tiletopiaFetch, tiletopiaJson, tiletopiaJsonByTileKeys } from '../coordination/api';
import { tiletopiaAssetId, useElementStore } from '../elements/store';

// nginx rewrites /tiles/ to tiletopia's /api/
const COMBINED_MODELS = '/tiles/v1/combined-models';
const FLY_SECONDS = 1;

export function combinedModelPath(id: string): string {
  return `${COMBINED_MODELS}/${encodeURIComponent(id)}`;
}

export interface ListedCombinedModel {
  id: string;
  name: string;
  models: {
    baseAssetId: string;
    newest: { id: string; name: string; tileKey: string } | null;
    otherVersionIds: string[];
  }[];
}

export interface CombinedModel extends ListedCombinedModel {
  isShared: boolean;
}

export async function listCombinedModels(): Promise<CombinedModel[]> {
  const { items } = await tiletopiaJson<{ items: ListedCombinedModel[] }>(COMBINED_MODELS);
  return items.map((item) => ({ ...item, isShared: false }));
}

export async function listSharedCombinedModels(tileKeys: string[]): Promise<CombinedModel[]> {
  if (tileKeys.length < 2) return [];
  const { items } = await tiletopiaJsonByTileKeys<{ items: ListedCombinedModel[] }>(COMBINED_MODELS, tileKeys);
  return items.map((item) => ({ ...item, isShared: true }));
}

export function readOfCombinedModel<T>({ id, models, isShared }: CombinedModel, route: string): Promise<T> {
  const path = `${combinedModelPath(id)}/${route}`;
  if (!isShared) return tiletopiaJson(path);
  return tiletopiaJsonByTileKeys(path, models.flatMap(({ newest }) => newest?.tileKey ?? []));
}

export async function saveCombinedModel(id: string, saved: { name: string; modelIds: string[] }): Promise<void> {
  await tiletopiaFetch(combinedModelPath(id), jsonBody('PUT', saved));
}

export async function deleteCombinedModel(id: string): Promise<void> {
  await tiletopiaFetch(combinedModelPath(id), { method: 'DELETE' });
}

function putNewestVersions({ models }: CombinedModel): Tiles3dLayer[] {
  const store = useTiles3dLayerStore.getState();
  const outdated = new Set(models.flatMap(({ newest, otherVersionIds }) => (newest ? otherVersionIds : [])));
  for (const layer of store.layers) {
    const assetId = tiletopiaAssetId(layer.url);
    if (assetId !== null && outdated.has(assetId)) store.removeLayer(layer.id);
  }
  return models.flatMap(({ newest }) => {
    if (!newest) return [];
    const known = store.layers.find((layer) => tiletopiaAssetId(layer.url) === newest.id);
    if (known) {
      store.setLayerVisible(known.id, true);
      return [known];
    }
    const url = withTileKey(`/tiles/v1/assets/${newest.id}/tileset.json`, newest.tileKey);
    const layer = { id: newest.id, name: newest.name, url, visible: true };
    store.putLayer(layer);
    return [layer];
  });
}

function namesOfDetached(placed: { name: string; sphere: BoundingSphere }[]): string[] {
  const touches = (a: BoundingSphere, b: BoundingSphere) =>
    Cartesian3.distance(a.center, b.center) <= a.radius + b.radius;
  return placed
    .filter((model) => !placed.some((other) => other !== model && touches(model.sphere, other.sphere)))
    .map(({ name }) => name);
}

export async function openCombinedModel(combined: CombinedModel): Promise<{ detachedNames: string[] }> {
  const layers = putNewestVersions(combined);
  if (layers.length === 0) return { detachedNames: [] };
  const elements = useElementStore.getState();
  elements.setShowsAllModels(layers.length > 1);
  elements.openModel(layers[0]);
  const viewer = getActiveCesiumViewer();
  if (!viewer) return { detachedNames: [] };
  const tilesets = await Promise.all(layers.map(({ id }) => loadedTileset(id)));
  const failed = layers.filter((_layer, index) => tilesets[index] === null);
  const placed = tilesets.flatMap((tileset, index) =>
    tileset ? [{ name: layers[index].name, sphere: tileset.boundingSphere }] : [],
  );
  if (placed.length > 0 && !viewer.isDestroyed()) {
    const whole = BoundingSphere.fromBoundingSpheres(placed.map(({ sphere }) => sphere));
    viewer.camera.flyToBoundingSphere(whole, { duration: FLY_SECONDS });
  }
  if (failed.length > 0) {
    throw new Error(`${failed.map(({ name }) => name).join(', ')} failed to load. The layer row says why.`);
  }
  return { detachedNames: placed.length > 1 ? namesOfDetached(placed) : [] };
}
