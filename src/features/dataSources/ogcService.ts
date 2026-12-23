/**
 * Adding an OGC service as a layer, for the services tab and for the chat's
 * data.add_service.
 */
import {
  loadPmtilesLayer,
  loadWfsLayer,
  useOgcLayerStore,
  type OGCLayer,
  type OGCType,
} from '../../store/ogcLayers';
import { randomUuid } from '../../lib/randomUuid';
import { assetUrlWithTileKey } from '../../lib/tiletopiaAssets';
import { fetchServiceAttribution, settledAttribution } from '../attribution/serviceAttribution';

/** A tileset comes from the server's own builder, so nobody adds one by URL. */
export type AddableServiceType = Exclude<OGCType, 'tileset' | 'branch'>;

export const SERVICE_TYPE_LABELS: Record<AddableServiceType, string> = {
  wms: 'WMS',
  wmts: 'WMTS',
  wfs: 'WFS',
  xyz: 'XYZ Tiles',
  pmtiles: 'PMTiles',
};

export const ADDABLE_SERVICE_TYPES = Object.keys(SERVICE_TYPE_LABELS) as AddableServiceType[];

async function loadService(layer: OGCLayer): Promise<string> {
  if (layer.type === 'pmtiles') {
    const info = await loadPmtilesLayer(layer);
    return `${layer.name}: ${info.kind}, zoom ${info.minZoom}–${info.maxZoom}`;
  }
  if (layer.type === 'wfs') return `${layer.name}: ${await loadWfsLayer(layer)} features`;
  return `Added ${layer.name}`;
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
  const layer: OGCLayer = { ...service, ...(attribution ? { attribution } : {}) };
  useOgcLayerStore.getState().putLayer(layer);
  try {
    const loaded = await loadService(layer);
    return problem ? `${loaded}. ${problem}` : loaded;
  } catch (failure) {
    useOgcLayerStore.getState().removeLayer(layer.id);
    throw failure;
  }
}
