import { agentLayersBounds, type LayerBounds } from '../../hooks/agentLayerBounds';
import { flyToBoundsOutsideView } from '../../lib/flyToBounds';
import { useAgentLayerStore } from '../../store/agentLayers';
import { arcgisCount, arcgisJson } from '../gisProject/arcgisFeatures';
import { projectData } from '../gisProject/dataFiles';
import { asNumber, asObject, asObjects, asText, type Json } from '../gisProject/esriRenderer';
import { esriPosition } from '../gisProject/esriPosition';
import type { LayerSource } from '../gisProject/gisProject';
import { placeLayer } from '../gisProject/placeLayer';
import { serviceLayer } from '../gisProject/portalItem';
import { usableBounds } from './capabilities';
import { limitToView } from './limitToView';
import { isWebMercator, mercatorLevels } from './mercatorTiles';
import { addListedService } from './ogcService';
import type { ServiceListing, ServiceRow, ServiceRowAction } from './serviceListing';

const EVERY_FEATURE = '1=1';

async function addFeatureLayer(name: string, url: string, credit?: string): Promise<string> {
  const selection = { url, where: EVERY_FEATURE };
  const total = await arcgisCount(selection);
  if (total === 0) throw new Error('It has no features.');
  const { bounds, note } = await limitToView({
    unit: 'features',
    total,
    countInside: (view) => arcgisCount({ ...selection, bounds: view }),
  });
  const source: LayerSource = { kind: 'arcgisFeatures', ...selection, credit, ...(bounds ? { bounds } : {}) };
  const outcome = await placeLayer(serviceLayer(name, source), projectData([], []));
  if (outcome.state === 'leftOut') throw new Error(outcome.reason);
  if (outcome.state !== 'onMap') throw new Error('It was not drawn.');
  const layer = useAgentLayerStore.getState().layers.find(({ id }) => id === outcome.layerId);
  if (!layer) throw new Error('It was removed while it loaded.');
  const drawnBounds = agentLayersBounds([layer]);
  if (drawnBounds) flyToBoundsOutsideView(drawnBounds);
  const count = layer.geojson.features.length.toLocaleString();
  const added = `${name}: ${count} features${note}`;
  return outcome.losses.length === 0 ? added : [note ? added : `${added}.`, ...outcome.losses].join(' ');
}

function featureAction(layer: Json, { name, url, isReadable }: { name: string; url: string; isReadable: boolean }): ServiceRowAction {
  const type = asText(layer.type) ?? 'Feature Layer';
  if (type !== 'Feature Layer') return { notDrawable: `Layers of the type ${type} are not read.` };
  if (!isReadable) return { notDrawable: 'The service does not let its features be read.' };
  return { addToMap: (credit) => addFeatureLayer(name, url, credit) };
}

const canQuery = ({ capabilities }: Json) => (asText(capabilities) ?? 'Query').split(',').includes('Query');

function mercatorBounds(value: unknown): LayerBounds | undefined {
  const extent = asObject(value);
  const { spatialReference } = extent ?? {};
  const lower = esriPosition({ x: extent?.xmin, y: extent?.ymin, z: 0, spatialReference });
  const upper = esriPosition({ x: extent?.xmax, y: extent?.ymax, z: 0, spatialReference });
  return lower && upper ? usableBounds([lower.longitude, lower.latitude, upper.longitude, upper.latitude]) : undefined;
}

function tilesAction(url: string, name: string, service: Json): ServiceRowAction {
  const tiles = asObject(service.tileInfo);
  const reference = asObject(tiles?.spatialReference);
  const origin = asObject(tiles?.origin);
  const code = asNumber(reference?.latestWkid) ?? asNumber(reference?.wkid);
  const levels = mercatorLevels(
    asObjects(tiles?.lods).map(({ level, resolution }) => ({
      id: String(level),
      resolution: asNumber(resolution) ?? Number.NaN,
      tileSize: asNumber(tiles?.cols) ?? Number.NaN,
      left: asNumber(origin?.x) ?? Number.NaN,
      top: asNumber(origin?.y) ?? Number.NaN,
    })),
  );
  if (!isWebMercator(String(code)) || !levels) {
    return { notDrawable: 'Its tiles are not in web Mercator (EPSG:3857).' };
  }
  return {
    addToMap: (credit) =>
      addListedService({
        name,
        type: 'xyz',
        url: `${url}/tile/{z}/{y}/{x}`,
        attribution: credit ?? asText(service.copyrightText) ?? undefined,
        bounds: mercatorBounds(service.fullExtent),
        tileZooms: { lowest: levels.lowest, highest: levels.highest },
      }),
  };
}

function groupName(layer: Json, layers: Json[]): string | null {
  const parent = layers.find(({ id }) => id === layer.parentLayerId);
  if (!parent) return null;
  return [groupName(parent, layers), asText(parent.name)].filter(Boolean).join(' / ');
}

function layerRows(url: string, serviceName: string, service: Json): ServiceRow[] {
  const kind = url.endsWith('/FeatureServer') ? 'FeatureServer' : 'MapServer';
  const layers = asObjects(service.layers);
  const isReadable = canQuery(service);
  const rows = layers
    .filter(({ type }) => type !== 'Group Layer')
    .map((layer): ServiceRow => {
      const name = asText(layer.name) ?? `${serviceName} ${String(layer.id)}`;
      const action = featureAction(layer, { name, url: `${url}/${String(layer.id)}`, isReadable });
      return { title: name, name: String(layer.id), group: groupName(layer, layers), kind, action };
    });
  const tables = asObjects(service.tables).map(
    ({ id, name }): ServiceRow => ({
      title: asText(name) ?? String(id),
      name: String(id),
      group: null,
      kind,
      action: { notDrawable: 'It is a table without places.' },
    }),
  );
  if (service.singleFusedMapCache !== true) return [...rows, ...tables];
  const wholeMap: ServiceRow = {
    title: `${serviceName}, the whole map as images`,
    name: 'tile',
    group: null,
    kind,
    action: tilesAction(url, serviceName, service),
  };
  return [wholeMap, ...rows, ...tables];
}

const OPENED_SERVICES = ['MapServer', 'FeatureServer'];

function directoryRows(root: string, directory: Json): ServiceRow[] {
  const folders = (Array.isArray(directory.folders) ? directory.folders : []).map(
    (folder): ServiceRow => ({
      title: String(folder),
      name: '',
      group: null,
      kind: 'Folder',
      action: { opensAddress: `${root}/${String(folder)}` },
    }),
  );
  const services = asObjects(directory.services).map(({ name, type }): ServiceRow => {
    const kind = String(type);
    return {
      title: String(name).split('/').at(-1) ?? String(name),
      name: '',
      group: null,
      kind,
      action: OPENED_SERVICES.includes(kind)
        ? { opensAddress: `${root}/${String(name)}/${kind}` }
        : { notDrawable: `Services of the type ${kind} are not read.` },
    };
  });
  return [...folders, ...services];
}

export async function arcgisListing(address: string): Promise<ServiceListing> {
  const url = address.split('?')[0].replace(/\/+$/, '');
  const [, root, path] = /^(.*\/rest\/services)\/?(.*)$/i.exec(url) ?? [];
  const answer = await arcgisJson(`${url}?f=json`);
  const service = /^(.*?)\/(MapServer|FeatureServer)(\/\d+)?$/i.exec(path);
  if (!service) {
    if (!Array.isArray(answer.services)) throw new Error('Only the folders, map services and feature services of an ArcGIS server are read.');
    return { title: path || new URL(url).host, rows: directoryRows(root, answer) };
  }
  const [, servicePath, , layerId] = service;
  const serviceName = servicePath.split('/').at(-1) ?? servicePath;
  if (!layerId) return { title: serviceName, rows: layerRows(url, serviceName, answer) };
  const name = asText(answer.name) ?? serviceName;
  return {
    title: name,
    rows: [
      {
        title: name,
        name: layerId.slice(1),
        group: null,
        kind: service[2],
        action: featureAction(answer, { name, url, isReadable: canQuery(answer) }),
      },
    ],
  };
}
