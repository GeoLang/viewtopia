import type { LayerBounds } from '../../hooks/agentLayerBounds';
import { authHeaders } from '../../lib/apiAuth';
import { HAS_SERVER } from '../../lib/deployment';
import { fetchWithPlatformToken } from '../../lib/platformToken';
import { randomUuid } from '../../lib/randomUuid';
import { toFeatureCollection, useAgentLayerStore, type AgentLayer } from '../../store/agentLayers';
import { useOgcLayerStore, wfsFeatureUrl, type OGCLayer } from '../../store/ogcLayers';
import { fetchServiceAttribution, settledAttribution } from '../attribution/serviceAttribution';
import { withDrawnFeatures, type Symbology } from '../symbology/symbology';
import { useTiles3dLayerStore } from '../../store/tiles3dLayers';
import { arcgisFeatures, arcgisJson, EVERY_FEATURE } from './arcgisFeatures';
import { asText } from './esriRenderer';
import { fileFeatures, type ProjectData } from './dataFiles';
import { baseName, type DataFile } from './filePaths';
import { projectRaster, rasterFile } from './rasterUpload';
import { plainStyle, type GisProjectLayer, type LayerStyle, type RasterSource } from './gisProject';
import { localRasterLayer } from '../localRasters/drawLocalRaster';
import { openLocalRaster, RasterNotDrawnError } from '../localRasters/localRasters';

export type LayerOutcome =
  | { state: 'waiting' }
  | { state: 'onMap'; layerId: string; losses: string[]; bounds?: LayerBounds }
  | { state: 'missingFile'; fileName: string }
  | { state: 'leftOut'; reason: string };

interface Drawable {
  geojson: GeoJSON.FeatureCollection;
  losses: string[];
  style: LayerStyle;
  opacity: number | null;
  labelField: string | null;
  attribution: string | null;
  arcgisLayerUrl?: string;
}

// arcgis files write category values as text, and the features have numbers
function withColumnTypes(symbology: Symbology | null, { features }: GeoJSON.FeatureCollection): Symbology | null {
  if (symbology?.kind !== 'categorized') return symbology;
  const { field, categories } = symbology;
  const isNumberColumn = features.some(({ properties }) => typeof properties?.[field] === 'number');
  if (!isNumberColumn) return symbology;
  return {
    ...symbology,
    categories: categories.map((category) => {
      const { value } = category;
      const isNumber = value !== '' && Number.isFinite(Number(value));
      return { ...category, value: isNumber ? Number(value) : value };
    }),
  };
}

function columnNamed(name: string | null, { features }: GeoJSON.FeatureCollection): string | null {
  if (name === null) return null;
  const columns = new Set(features.flatMap(({ properties }) => Object.keys(properties ?? {})));
  if (columns.has(name)) return name;
  return [...columns].find((column) => column.toLowerCase() === name.toLowerCase()) ?? null;
}

// arcgis and a geopackage can write the same column in different case
function withColumnNames(symbology: Symbology, geojson: GeoJSON.FeatureCollection): { symbology: Symbology | null; missing: string | null } {
  if (symbology.kind === 'expression') return { symbology, missing: null };
  const fields = symbology.kind === 'rules' ? symbology.rules.map(({ field }) => field) : [symbology.field];
  const columns = new Map(fields.map((field) => [field, columnNamed(field, geojson)]));
  const missing = fields.find((field) => columns.get(field) === null) ?? null;
  if (missing) return { symbology: null, missing };
  const column = (field: string) => columns.get(field) ?? field;
  if (symbology.kind === 'rules') {
    const rules = symbology.rules.map((rule) => ({ ...rule, field: column(rule.field) }));
    return { symbology: { ...symbology, rules }, missing };
  }
  return { symbology: { ...symbology, field: column(symbology.field) }, missing };
}

function drawFeatures(layer: GisProjectLayer, drawable: Drawable): LayerOutcome {
  const { geojson, style, opacity, labelField, attribution, arcgisLayerUrl } = drawable;
  const losses = [...drawable.losses, ...layer.losses, ...style.losses];
  const named = style.symbology && withColumnNames(style.symbology, geojson);
  if (named?.missing) losses.push(`The classes are dropped, the data has no column ${named.missing}.`);
  const symbology = withColumnTypes(named?.symbology ?? null, geojson);
  const labelColumn = columnNamed(labelField, geojson);
  if (labelField && !labelColumn) losses.push(`The labels are dropped, the data has no column ${labelField}.`);
  const id = randomUuid();
  const drawn: AgentLayer = {
    id,
    name: layer.name,
    geojson,
    visible: layer.isVisible,
    ...(style.color ? { color: style.color } : {}),
    style: { ...style.size, ...(opacity === null ? {} : { opacity }), ...(style.isHollow ? { filled: false } : {}) },
    ...(layer.zoomRange ? { zoomRange: layer.zoomRange } : {}),
    ...(labelColumn ? { labelField: labelColumn } : {}),
    ...(symbology ? { symbology } : {}),
    ...(attribution ? { attribution } : {}),
    ...(arcgisLayerUrl ? { arcgisLayerUrl } : {}),
  };
  useAgentLayerStore.getState().addLayer(withDrawnFeatures(drawn), false);
  return { state: 'onMap', layerId: id, losses };
}

const DRAWN_AT_EVERY_ZOOM = 'It is drawn at every zoom.';

async function drawTiles(layer: GisProjectLayer, type: 'wms' | 'xyz', url: string): Promise<Extract<LayerOutcome, { state: 'onMap' }>> {
  const service: OGCLayer = { id: randomUuid(), name: layer.name, url, type, visible: layer.isVisible };
  const { attribution, problem } = await settledAttribution(fetchServiceAttribution(service));
  useOgcLayerStore.getState().putLayer({
    ...service,
    ...(layer.opacity === null ? {} : { opacity: layer.opacity }),
    ...(attribution ? { attribution } : {}),
  });
  const zoomLoss = layer.zoomRange ? [DRAWN_AT_EVERY_ZOOM] : [];
  return { state: 'onMap', layerId: service.id, losses: [...layer.losses, ...(problem ? [problem] : []), ...zoomLoss] };
}

// cesium draws no other type of i3s layer
const DRAWN_SCENE_TYPES = ['3DObject', 'IntegratedMesh'];

async function drawSceneLayer(layer: GisProjectLayer, url: string, credit: string | null): Promise<LayerOutcome> {
  const description = await arcgisJson(`${url}?f=json`);
  const type = asText(description.layerType);
  if (!type || !DRAWN_SCENE_TYPES.includes(type)) {
    return { state: 'leftOut', reason: `3D layers of the type ${type ?? 'unknown'} are not read.` };
  }
  const id = randomUuid();
  const attribution = asText(description.copyrightText) ?? credit;
  useTiles3dLayerStore.getState().putLayer({
    id,
    name: layer.name,
    url,
    visible: layer.isVisible,
    ...(attribution ? { attribution } : {}),
  });
  return { state: 'onMap', layerId: id, losses: ['It is drawn on the globe only. Colours, edges and filters of the scene are dropped.'] };
}

async function wfsFeatures(name: string, url: string): Promise<GeoJSON.FeatureCollection> {
  const response = await fetchWithPlatformToken(wfsFeatureUrl({ id: '', name, type: 'wfs', url }));
  if (!response.ok) throw new Error(`The WFS answered HTTP ${response.status}.`);
  const collection = toFeatureCollection(await response.json());
  if (!collection?.features.length) throw new Error('The WFS gave no features.');
  return collection;
}

async function drawLocalRaster(layer: GisProjectLayer, source: RasterSource, files: DataFile[]): Promise<LayerOutcome> {
  const { name, isVisible, opacity, losses } = layer;
  const { path, crs, style } = source;
  const data = rasterFile(source, files);
  if (!data) return { state: 'missingFile', fileName: baseName(path) };
  try {
    const raster = await openLocalRaster({ name, data, files, crs, style });
    const drawn = { ...localRasterLayer(raster), visible: isVisible, ...(opacity === null ? {} : { opacity }) };
    useOgcLayerStore.getState().putLayer(drawn);
    const colorLoss = style && raster.hasLostNumbers ? ['It is drawn in the colours of its file.'] : [];
    const zoomLoss = layer.zoomRange ? [DRAWN_AT_EVERY_ZOOM] : [];
    return { state: 'onMap', layerId: raster.id, losses: [...losses, ...colorLoss, ...zoomLoss], bounds: raster.bounds };
  } catch (failure) {
    if (!(HAS_SERVER && failure instanceof RasterNotDrawnError && failure.fitsServer)) throw failure;
    throw new Error(`${failure.message} Sign in and open the project again to upload it.`);
  }
}

async function place(layer: GisProjectLayer, data: ProjectData): Promise<LayerOutcome> {
  const { source } = layer;
  const given = { losses: [], style: layer.style ?? plainStyle(), opacity: layer.opacity, labelField: layer.labelField, attribution: null };
  switch (source.kind) {
    case 'leftOut':
      return { state: 'leftOut', reason: source.reason };
    case 'tiles':
      return drawTiles(layer, source.type, source.url);
    case 'raster': {
      if (!authHeaders().Authorization) return drawLocalRaster(layer, source, data.files);
      const raster = await projectRaster(source, data.files);
      if (!raster) return { state: 'missingFile', fileName: baseName(source.path) };
      return { ...(await drawTiles(layer, 'xyz', raster.tilesUrl)), bounds: raster.bounds };
    }
    case 'sceneLayer':
      return drawSceneLayer(layer, source.url, source.credit);
    case 'wfs':
      return drawFeatures(layer, { ...given, geojson: await wfsFeatures(layer.name, source.url) });
    case 'arcgisFeatures': {
      const service = await arcgisFeatures(source);
      const { geojson } = service;
      const attribution = source.credit ?? service.attribution;
      const arcgisLayerUrl = source.where === EVERY_FEATURE ? source.url : undefined;
      if (layer.style) return drawFeatures(layer, { ...given, geojson, attribution, arcgisLayerUrl });
      return drawFeatures(layer, { ...service, attribution, arcgisLayerUrl, losses: [], opacity: (layer.opacity ?? 1) * service.alpha });
    }
    case 'file': {
      const features = await fileFeatures(source, data);
      if (features) return drawFeatures(layer, { ...given, ...features });
      const fileName = baseName(source.path);
      return { state: 'missingFile', fileName: source.layerName ? `${fileName}, layer ${source.layerName}` : fileName };
    }
  }
}

export async function placeLayer(layer: GisProjectLayer, data: ProjectData): Promise<LayerOutcome> {
  try {
    return await place(layer, data);
  } catch (failure) {
    // one service or file that fails leaves the other layers of the project alone
    return { state: 'leftOut', reason: failure instanceof Error ? failure.message : String(failure) };
  }
}
