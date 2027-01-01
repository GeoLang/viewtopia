import { circle } from '@turf/turf';
import { canonicalJson } from '../../projects/mergeProjectMaps';
import { branchIdOfLayer } from '../../lib/branchFeatures';
import { layerOfTileUrl } from '../../lib/geoplumb';
import { imageryAssetIn, modelAssetIn } from '../../lib/tiletopiaAssets';
import { overridesFor } from '../../live/documentBridge';
import { featuresToGeoJSON, type DrawnFeature } from '../../store/draw';
import { useAgentLayerStore, type AgentLayer } from '../../store/agentLayers';
import {
  isFromLocalFile,
  setParam,
  useOgcLayerStore,
  wfsAgentLayerId,
  wfsTypeNames,
  wmsLayerNames,
  type OGCLayer,
} from '../../store/ogcLayers';
import { isLocalFileLayer, useTiles3dLayerStore, type Tiles3dLayer } from '../../store/tiles3dLayers';
import { completeFeatures } from '../featureDisplay/featureFilter';
import type { ListedService } from '../dataSources/serviceListing';
import { serviceAddressProblem, type EntrySource, type EntryStyle, type FileSource, type ServiceSource } from './content';

interface MapLayer {
  id: string;
  name: string;
  credit: string;
  isVisible: boolean;
}

export interface AddableLayer extends MapLayer {
  source: EntrySource;
  style: EntryStyle | undefined;
  // a branch layer can draw another branch than the one a catalogue draws
  branchId: string | null;
}

export interface CopiedLayer extends MapLayer {
  features: GeoJSON.FeatureCollection;
  style: EntryStyle | undefined;
  source?: FileSource;
}

export interface OtherLayer extends MapLayer {
  problem: string;
}

function withoutParameters(address: string, names: string[]): string {
  const [base, query = ''] = address.split('?');
  const kept = [...new URLSearchParams(query)].filter(([key]) => !names.includes(key.toLowerCase()));
  return kept.length === 0 ? base : `${base}?${new URLSearchParams(kept)}`;
}

function withParameter(address: string, name: string, value: string): string {
  const [base, query = ''] = address.split('?');
  const parameters = new URLSearchParams(query);
  setParam(parameters, name, value);
  return `${base}?${parameters}`;
}

export function sourceOfService(service: ListedService): ServiceSource {
  const { type, url, bounds, tileZooms } = service;
  const area = bounds ? { bounds } : {};
  if (type === 'wms') {
    const layer = wmsLayerNames({ ...service, type, id: '' });
    return { kind: 'service', type, url: withoutParameters(url, ['layers']), layer, ...area };
  }
  if (type === 'wfs') {
    const layer = wfsTypeNames({ ...service, type, id: '' });
    // the box is the map view the features were read for
    const address = withoutParameters(url, ['typenames', 'typename', 'layers', 'bbox']);
    return { kind: 'service', type, url: address, layer, ...area };
  }
  return { kind: 'service', type, url, ...area, ...(tileZooms ? { tile_zooms: tileZooms } : {}) };
}

export function serviceOfSource(source: ServiceSource, name: string): ListedService {
  const area = source.bounds ? { bounds: source.bounds } : {};
  if ('layer' in source) {
    const { type, url, layer } = source;
    return { name, type, url: withParameter(url, type === 'wms' ? 'layers' : 'typenames', layer), ...area };
  }
  return { name, type: source.type, url: source.url, ...area, ...(source.tile_zooms ? { tileZooms: source.tile_zooms } : {}) };
}

function styleOfFeatures(layer: AgentLayer): EntryStyle | undefined {
  const { resultUrl: _hasKey, liveFeed: _notInCatalogue, symbology, zoomRange, ...style } = overridesFor(layer) ?? {};
  const shared = { ...style, ...(symbology ? { symbology } : {}), ...(zoomRange ? { zoomRange } : {}) };
  // json leaves out the fields that addGeoJsonLayer sets to undefined
  return Object.keys(shared).length === 0 ? undefined : JSON.parse(JSON.stringify(shared));
}

export function drawnLayer(drawn: DrawnFeature[]): CopiedLayer {
  const { features } = featuresToGeoJSON(drawn);
  const [{ color, lineWidth }] = drawn;
  return {
    id: 'drawn-features',
    name: 'Drawn features',
    credit: '',
    isVisible: true,
    features: {
      type: 'FeatureCollection',
      features: features.map((feature, index) => {
        const { coords, radius } = drawn[index];
        return radius === undefined ? feature : circle(coords[0], radius, { units: 'meters', properties: feature.properties });
      }),
    },
    style: { color, style: { lineWidth } },
  };
}

const styleOfImages = ({ opacity }: OGCLayer): EntryStyle | undefined =>
  opacity === undefined || opacity === 1 ? undefined : { style: { opacity } };

function describeFeatures(layer: AgentLayer): DescribedLayer {
  const about = { id: layer.id, name: layer.name, credit: layer.attribution ?? '', isVisible: layer.visible !== false };
  if (layer.liveFeed) return { ...about, problem: 'It is a live feed.' };
  if (layer.staysInBrowser) return { ...about, problem: 'Its features stay in this browser.' };
  const style = styleOfFeatures(layer);
  const branchId = branchIdOfLayer(layer.id);
  if (branchId && layer.datasetIds?.length === 1) {
    return { ...about, source: { kind: 'dataset', dataset_id: layer.datasetIds[0] }, style, branchId };
  }
  if (!layer.arcgisLayerUrl) {
    return { ...about, features: completeFeatures(layer), style, ...(layer.catalogueFile ? { source: layer.catalogueFile } : {}) };
  }
  const problem = serviceAddressProblem(layer.arcgisLayerUrl);
  if (problem) return { ...about, problem };
  return { ...about, source: { kind: 'service', type: 'arcgis', url: layer.arcgisLayerUrl }, style, branchId: null };
}

function describeService(layer: OGCLayer, features: AgentLayer | undefined): AddableLayer | OtherLayer {
  const { type, url } = layer;
  const isVisible = (features ?? layer).visible !== false;
  const about = { id: features?.id ?? layer.id, name: layer.name, credit: layer.attribution ?? '', isVisible };
  const style = features ? styleOfFeatures(features) : styleOfImages(layer);
  const addable = (source: EntrySource, branchId: string | null = null) => ({ ...about, source, style, branchId });

  if (type === 'local-raster' || isFromLocalFile(layer)) return { ...about, problem: 'It is a file in this browser.' };
  if (type === 'tileset') return { ...about, problem: 'Vector tilesets of this server cannot be shared by their id.' };
  if (type === 'branch') {
    const [datasetId] = layer.datasetIds ?? [];
    return addable({ kind: 'dataset', dataset_id: datasetId }, branchIdOfLayer(layer.id));
  }
  const assetId = imageryAssetIn(url);
  if (assetId) return addable({ kind: 'asset', asset_id: assetId, form: 'imagery' });
  const liveLayer = layerOfTileUrl(url);
  if (liveLayer !== null) return addable({ kind: 'live_raster', layer: liveLayer });
  if (url.startsWith('/')) return { ...about, problem: 'It is an address of this server.' };
  const problem = serviceAddressProblem(url);
  return problem ? { ...about, problem } : addable(sourceOfService({ ...layer, type }));
}

function describeModel(layer: Tiles3dLayer): AddableLayer | OtherLayer {
  const about = { id: layer.id, name: layer.name, credit: layer.attribution ?? '', isVisible: layer.visible };
  const assetId = modelAssetIn(layer.url);
  if (isLocalFileLayer(layer)) return { ...about, problem: 'It is a file in this browser.' };
  if (!assetId) return { ...about, problem: 'It is a 3D layer of another server.' };
  const style = layer.voxelStyle && { voxels: layer.voxelStyle };
  return { ...about, source: { kind: 'asset', asset_id: assetId, form: 'tiles3d' }, style, branchId: null };
}

export type DescribedLayer = AddableLayer | CopiedLayer | OtherLayer;

export const isCopied = (layer: DescribedLayer): layer is CopiedLayer => 'features' in layer;
export const isAddable = (layer: DescribedLayer): layer is AddableLayer => 'branchId' in layer;

interface LayersOnMap {
  features: AgentLayer[];
  services: OGCLayer[];
  models: Tiles3dLayer[];
}

function describeLayers({ features, services, models }: LayersOnMap): DescribedLayer[] {
  const wfsFeatures = new Map(
    services.filter(({ type }) => type === 'wfs').map((service) => [service.id, wfsAgentLayerId(service)]),
  );
  const ofServices = new Set(wfsFeatures.values());
  return [
    ...models.map(describeModel),
    ...features.filter(({ id }) => !ofServices.has(id)).map(describeFeatures),
    ...services.map((service) => describeService(service, features.find(({ id }) => id === wfsFeatures.get(service.id)))),
  ];
}

export function useDescribedLayers(): DescribedLayer[] {
  const features = useAgentLayerStore((s) => s.layers);
  const services = useOgcLayerStore((s) => s.layers);
  const models = useTiles3dLayerStore((s) => s.layers);
  return describeLayers({ features, services, models });
}

export const describedLayers = () =>
  describeLayers({
    features: useAgentLayerStore.getState().layers,
    services: useOgcLayerStore.getState().layers,
    models: useTiles3dLayerStore.getState().layers,
  });

export function layerWithSource(layers: DescribedLayer[], source: EntrySource): DescribedLayer | undefined {
  const wanted = sourceKey(source);
  return layers.find((layer) => 'source' in layer && layer.source && sourceKey(layer.source) === wanted);
}

function sourceKey(source: EntrySource): string {
  if (source.kind !== 'service') return canonicalJson(source);
  const { bounds: _bounds, tile_zooms: _zooms, ...address } = { tile_zooms: undefined, ...source };
  return canonicalJson(address);
}
