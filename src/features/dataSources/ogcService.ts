/**
 * Adding an OGC service as a layer, for the services tab and for the chat's
 * data.add_service.
 */
import {
  countWfsFeatures,
  loadPmtilesLayer,
  loadWfsLayer,
  setParam,
  urlParam,
  useOgcLayerStore,
  type OGCLayer,
  type OGCType,
} from '../../store/ogcLayers';
import { randomUuid } from '../../lib/randomUuid';
import { flyToBoundsOutsideView } from '../../lib/flyToBounds';
import { takesPlatformToken } from '../../lib/platformToken';
import type { ViewBounds } from '../../lib/viewBounds';
import { assetUrlWithTileKey } from '../../lib/tiletopiaAssets';
import { fetchServiceAttribution, settledAttribution } from '../attribution/serviceAttribution';
import { limitToView, type ViewLimit } from './limitToView';

/** A tileset comes from the server's own builder, so nobody adds one by URL. */
export type AddableServiceType = Exclude<OGCType, 'tileset' | 'branch' | 'local-raster'>;

export const SERVICE_TYPE_LABELS: Record<AddableServiceType, string> = {
  wms: 'WMS',
  wmts: 'WMTS',
  wfs: 'WFS',
  xyz: 'XYZ Tiles',
  pmtiles: 'PMTiles',
};

export const ADDABLE_SERVICE_TYPES = Object.keys(SERVICE_TYPE_LABELS) as AddableServiceType[];

function withinBounds(layer: OGCLayer, { south, west, north, east }: ViewBounds): OGCLayer {
  const [base, query] = layer.url.split('?');
  const parameters = new URLSearchParams(query);
  // WFS takes the latitude first when the system is written as a urn
  setParam(parameters, 'bbox', `${south},${west},${north},${east},urn:ogc:def:crs:EPSG::4326`);
  return { ...layer, url: `${base}?${parameters}` };
}

async function wfsLimit(layer: OGCLayer): Promise<ViewLimit> {
  return limitToView({
    unit: 'features',
    total: urlParam(layer.url, ['count']) ? null : await countWfsFeatures(layer),
    countInside: (view) => countWfsFeatures(withinBounds(layer, view)),
  });
}

async function loadWfs(layer: OGCLayer, { count, note }: ViewLimit): Promise<string> {
  const drawn = await loadWfsLayer(layer, count);
  // MapServer counts a few more features in a box than it gives
  const counted = count !== null && drawn < count ? ` of the ${count} the service counts` : '';
  return `${layer.name}: ${drawn} features${counted}${note}`;
}

async function loadService(layer: OGCLayer): Promise<string> {
  if (layer.type === 'pmtiles') {
    const info = await loadPmtilesLayer(layer);
    return `${layer.name}: ${info.kind}, zoom ${info.minZoom}–${info.maxZoom}`;
  }
  if (layer.bounds) flyToBoundsOutsideView(layer.bounds);
  const lowest = layer.tileZooms?.lowest ?? 0;
  return lowest > 0 ? `Added ${layer.name}. It is drawn from zoom ${lowest} on` : `Added ${layer.name}`;
}

async function putService(service: OGCLayer, problem?: string): Promise<string> {
  const limit = service.type === 'wfs' ? await wfsLimit(service) : null;
  const layer = limit?.bounds ? withinBounds(service, limit.bounds) : service;
  useOgcLayerStore.getState().putLayer(layer);
  try {
    const loaded = limit ? await loadWfs(layer, limit) : await loadService(layer);
    return problem ? `${loaded}. ${problem}` : loaded;
  } catch (failure) {
    useOgcLayerStore.getState().removeLayer(layer.id);
    throw failure;
  }
}

/**
 * Add the service and, for the two kinds that are requests rather than tile
 * templates, load it. Answers what to show about it. A failed request takes the
 * layer back off and throws.
 */
export async function addOgcService(
  name: string,
  url: string,
  type: AddableServiceType,
): Promise<string> {
  const service: OGCLayer = { id: randomUuid(), name, url: await assetUrlWithTileKey(url), type };
  const { attribution, problem } = await settledAttribution(fetchServiceAttribution(service));
  return putService({ ...service, ...(attribution ? { attribution } : {}) }, problem);
}

export const addableService = (service: Omit<OGCLayer, 'id' | 'type'> & { type: AddableServiceType }) => ({
  service,
  addToMap: (credit?: string) => addListedService({ ...service, attribution: credit ?? service.attribution }),
});

export async function addListedService(listed: Omit<OGCLayer, 'id'>): Promise<string> {
  const service: OGCLayer = { ...listed, id: randomUuid() };
  // the credit of a platform layer is in ptolemy, not in the capabilities of the service
  if (!takesPlatformToken(service.url)) return putService(service);
  const { attribution, problem } = await settledAttribution(fetchServiceAttribution(service));
  return putService({ ...service, attribution }, problem);
}
