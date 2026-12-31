import { zoomRangeOfScales } from '../symbology/qmlStyle';
import { arcgisRasterStyle } from './arcgisRasterStyle';
import {
  asNumber,
  asObject,
  asObjects,
  asText,
  cimStyle,
  esriExtent,
  labelColumn,
  type Json,
} from './esriRenderer';
import {
  NEEDS_LOGIN,
  plainStyle,
  type GisProject,
  type GisProjectLayer,
  type GisProjectMap,
  type LayerSource,
} from './gisProject';

type Definitions = Map<string, Json>;

const DATABASE_FACTORIES = ['SDE', 'Sql', 'OLEDB'];

function connectionValue(connection: string, key: string): string | null {
  const pair = connection.split(';').find((part) => part.trim().toUpperCase().startsWith(`${key}=`));
  return pair?.slice(pair.indexOf('=') + 1).trim() || null;
}

function workspaceSource(connection: Json): LayerSource {
  const workspace = asText(connection.workspaceConnectionString) ?? '';
  const factory = asText(connection.workspaceFactory) ?? '';
  const dataset = asText(connection.dataset) ?? '';
  const folder = connectionValue(workspace, 'DATABASE') ?? '';
  if (factory === 'FeatureService') {
    const url = connectionValue(workspace, 'URL');
    return url
      ? { kind: 'arcgisFeatures', url: `${url.replace(/\/$/, '')}/${dataset}`, where: '1=1' }
      : { kind: 'leftOut', reason: 'The project has no address for this service.' };
  }
  if (factory === 'Shapefile') {
    return { kind: 'file', path: `${folder}/${dataset.replace(/\.shp$/i, '')}.shp`, layerName: null };
  }
  if (factory === 'FileGDB') return { kind: 'file', path: folder, layerName: dataset };
  if (/\.(gpkg|geodatabase|sqlite)$/i.test(folder)) {
    return { kind: 'file', path: folder, layerName: dataset.replace(/^main\./i, '') };
  }
  if (DATABASE_FACTORIES.includes(factory)) {
    return { kind: 'leftOut', reason: `Database tables are not read (${dataset}).` };
  }
  return { kind: 'leftOut', reason: `Data of the type ${factory || 'unknown'} is not read.` };
}

function rasterSource(layer: Json): { source: LayerSource; losses: string[] } {
  const connection = asObject(layer.dataConnection) ?? {};
  const factory = asText(connection.workspaceFactory) ?? '';
  const dataset = asText(connection.dataset) ?? '';
  const folder = connectionValue(asText(connection.workspaceConnectionString) ?? '', 'DATABASE') ?? '';
  if (!dataset || !['Raster', 'FileGDB'].includes(factory)) {
    const reason = `Rasters of the type ${factory || String(connection.type)} are not read. Save it as a GeoTIFF.`;
    return { source: { kind: 'leftOut', reason }, losses: [] };
  }
  const { style, losses } = arcgisRasterStyle(asObject(layer.colorizer));
  // a geodatabase raster has no file of its own, so an export with its name is asked for
  const path = factory === 'FileGDB' ? `${dataset}.tif` : `${folder}/${dataset}`;
  return { source: { kind: 'raster', path, crs: null, style }, losses };
}

function serviceSource(connection: Json): LayerSource {
  const server = asObject(connection.serverConnection);
  if (server && server.anonymous !== true) return { kind: 'leftOut', reason: NEEDS_LOGIN };
  const url = asText(connection.url) ?? asText(server?.url) ?? '';
  switch (connection.type) {
    case 'CIMWMSServiceConnection': {
      const layerName = asText(connection.layerName) ?? '';
      return { kind: 'tiles', type: 'wms', url: `${url}${url.includes('?') ? '&' : '?'}layers=${encodeURIComponent(layerName)}` };
    }
    case 'CIMWMTSServiceConnection':
      return { kind: 'leftOut', reason: 'WMTS layers are not read. Add the tile address in Data Sources.' };
    case 'CIMAGSServiceConnection':
      return { kind: 'tiles', type: 'xyz', url: `${url}/tile/{z}/{y}/{x}` };
    default:
      return { kind: 'leftOut', reason: `Connections of the type ${String(connection.type)} are not read.` };
  }
}

const LEFT_OUT_TYPES: Record<string, string> = {
  CIMVectorTileLayer: 'Vector tile layers with their style are not read.',
  CIMDynamicServiceLayer: 'Map image services are not read.',
  CIMAnnotationLayer: 'Annotation is not read.',
};

function layerSource(layer: Json): { source: LayerSource; losses: string[] } {
  if (layer.type === 'CIMRasterLayer') return rasterSource(layer);
  const table = asObject(layer.featureTable);
  if (layer.type === 'CIMTiledServiceLayer' || layer.type === 'CIMWMSLayer') {
    const connection = asObject(layer.serviceConnection);
    if (connection) return { source: serviceSource(connection), losses: [] };
  }
  if (layer.type !== 'CIMFeatureLayer' || !table) {
    const type = String(layer.type);
    return { source: { kind: 'leftOut', reason: LEFT_OUT_TYPES[type] ?? `Layers of the type ${type} are not read.` }, losses: [] };
  }
  let connection = asObject(table.dataConnection) ?? {};
  const isJoined = connection.type === 'CIMRelQueryTableDataConnection';
  if (isJoined) connection = asObject(connection.sourceTable) ?? {};
  const source = workspaceSource(connection);
  const filter = asText(table.definitionExpression);
  const joinLoss = isJoined ? ['Joined columns are dropped.'] : [];
  if (!filter) return { source, losses: joinLoss };
  if (source.kind === 'arcgisFeatures') return { source: { ...source, where: filter }, losses: joinLoss };
  return { source, losses: [...joinLoss, `All features are drawn, the project had the filter ${filter}`] };
}

function readLayer(layer: Json, isVisible: boolean): GisProjectLayer {
  const { source, losses } = layerSource(layer);
  const layerOpacity = 1 - (asNumber(layer.transparency) ?? 0) / 100;
  const read = {
    name: asText(layer.name) ?? 'Layer',
    isVisible,
    source,
    zoomRange: zoomRangeOfScales(asNumber(layer.minScale), asNumber(layer.maxScale)),
  };
  if (layer.type !== 'CIMFeatureLayer') {
    return { ...read, style: plainStyle(), opacity: layerOpacity, labelField: null, losses };
  }
  const { style, alpha } = cimStyle(asObject(layer.renderer));
  const [labelClass, ...otherClasses] = asObjects(layer.labelClasses);
  const label = labelColumn(layer.labelVisibility === true ? asText(labelClass?.expression) : null);
  const classLoss = label.labelField && otherClasses.length > 0 ? ['Only the first label class is read.'] : [];
  return {
    ...read,
    style,
    opacity: layerOpacity * alpha,
    labelField: label.labelField,
    losses: [...losses, ...label.losses, ...classLoss],
  };
}

function layersOf(references: unknown, definitions: Definitions, isParentVisible: boolean): GisProjectLayer[] {
  if (!Array.isArray(references)) return [];
  return references.flatMap((reference) => {
    const layer = definitions.get(String(reference));
    if (!layer) return [];
    const isVisible = isParentVisible && layer.visibility === true;
    return layer.type === 'CIMGroupLayer'
      ? layersOf(layer.layers, definitions, isVisible)
      : [readLayer(layer, isVisible)];
  });
}

const readMap = (map: Json, definitions: Definitions): GisProjectMap => ({
  name: asText(map.name) ?? 'Map',
  layers: layersOf(map.layers, definitions, true),
  extent: esriExtent(map.defaultExtent),
});

const programName = (version: unknown) => (asText(version) ? `ArcGIS Pro ${String(version)}` : 'ArcGIS Pro');

export function readArcgisDocument(text: string, fileName: string): GisProject {
  const document = JSON.parse(text) as Json;
  const definitions: Definitions = new Map(
    asObjects(document.layerDefinitions).map((layer) => [String(layer.uRI), layer]),
  );
  const map = asObject(document.mapDefinition) ?? { name: fileName, layers: document.layers };
  if (document.type !== 'CIMMapDocument' && document.type !== 'CIMLayerDocument') {
    throw new Error('It is not a map or layer file of ArcGIS Pro.');
  }
  return { program: programName(document.version), maps: [readMap(map, definitions)] };
}

const URI_PREFIX = 'CIMPATH=';

export function readArcgisProject(entries: Record<string, Uint8Array>): GisProject {
  const decoder = new TextDecoder();
  if (!entries['GISProject.json']) {
    throw new Error(
      'Only projects saved in ArcGIS Pro 3 are read. Save it in version 3, or save the map as a .mapx file.',
    );
  }
  const definitions: Definitions = new Map(
    Object.entries(entries)
      .filter(([path]) => path.toLowerCase().endsWith('.json'))
      .map(([path, bytes]) => [`${URI_PREFIX}${path}`, JSON.parse(decoder.decode(bytes)) as Json]),
  );
  const maps = [...definitions.values()].filter(({ type }) => type === 'CIMMap');
  if (maps.length === 0) throw new Error('The project has no map.');
  const version = /<Version>([^<]+)</.exec(decoder.decode(entries['DocumentInfo.xml'] ?? new Uint8Array()))?.[1];
  return { program: programName(version), maps: maps.map((map) => readMap(map, definitions)) };
}
