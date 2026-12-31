import type { LayerBounds } from '../../hooks/agentLayerBounds';
import { setParam } from '../../store/ogcLayers';
import {
  childrenNamed,
  firstChild,
  UnreadableStyleError,
  vectorStyleOf,
  type QmlConversion,
} from '../symbology/qmlStyle';
import { unsupportedSource } from '../symbology/sldConversion';
import { qgisRasterStyle } from './qgisRasterStyle';
import {
  NEEDS_LOGIN,
  plainStyle,
  type GisProject,
  type GisProjectLayer,
  type GisProjectMap,
  type LayerSource,
} from './gisProject';

const childText = (parent: Element, name: string) => firstChild(parent, name)?.textContent?.trim() ?? '';

const decoded = (text: string) => text.replace(/(%[0-9a-f]{2})+/gi, decodeURIComponent);

const LOGIN_KEYS = ['username', 'user', 'password', 'authcfg'];

function quotedPairs(datasource: string): Map<string, string> {
  const pairs = new Map<string, string>();
  for (const [, key, quoted, bare] of datasource.matchAll(/([\w-]+)=(?:'((?:[^'\\]|\\.)*)'|(\S+))/g)) {
    pairs.set(key.toLowerCase(), quoted ?? bare);
  }
  return pairs;
}

function serviceSource(datasource: string, source: (pairs: Map<string, string>, url: string) => LayerSource): LayerSource {
  const pairs = quotedPairs(datasource);
  if (LOGIN_KEYS.some((key) => pairs.get(key))) return { kind: 'leftOut', reason: NEEDS_LOGIN };
  const url = pairs.get('url');
  return url ? source(pairs, url) : { kind: 'leftOut', reason: 'The project has no address for this service.' };
}

function withLayerNames(url: string, key: string, names: string[]): string {
  const [base, query = ''] = url.split('?');
  const params = new URLSearchParams(query);
  setParam(params, key, names.join(','));
  return `${base}?${params}`;
}

function tileTemplate(url: string): LayerSource {
  // qgis takes several addresses for one tile layer, separated by commas
  const template = url.split(/,\s*(?=https?:)/)[0].trim();
  const missing = ['{x}', '{y}', '{z}'].filter((part) => !template.includes(part));
  if (missing.length > 0) {
    return { kind: 'leftOut', reason: `Its tile address has no ${missing.join(', ')}.` };
  }
  return { kind: 'tiles', type: 'xyz', url: template };
}

function wmsProviderSource(datasource: string): LayerSource {
  const pairs = datasource.split('&').map((pair) => {
    const at = pair.indexOf('=');
    return at < 0 ? [pair, ''] : [pair.slice(0, at), decoded(pair.slice(at + 1))];
  });
  const settingOf = (name: string) => pairs.find(([key]) => key.toLowerCase() === name)?.[1] ?? '';
  if (LOGIN_KEYS.some(settingOf)) return { kind: 'leftOut', reason: NEEDS_LOGIN };
  if (settingOf('interpretation')) {
    return { kind: 'leftOut', reason: 'Tiles that encode heights as colours are not drawn.' };
  }
  const url = settingOf('url');
  const type = settingOf('type');
  if (type === 'xyz') return tileTemplate(url);
  if (type || !url) return { kind: 'leftOut', reason: `Tile layers of type ${type || 'unknown'} are not read.` };
  if (settingOf('tilematrixset')) {
    return { kind: 'leftOut', reason: 'WMTS layers are not read. Add the tile address in Data Sources.' };
  }
  const names = pairs.filter(([key]) => key === 'layers').map(([, name]) => name);
  return { kind: 'tiles', type: 'wms', url: withLayerNames(url, 'layers', names) };
}

function fileSource(datasource: string): LayerSource {
  const [path, ...options] = datasource.split('|');
  const layerName = options.find((option) => option.startsWith('layername='))?.slice('layername='.length);
  return { kind: 'file', path: path.replace(/^\/vsizip\//, ''), layerName: layerName ?? null };
}

function rasterSource(layer: Element, datasource: string): { source: LayerSource; losses: string[] } {
  if (/^[A-Z_0-9]{3,}:/.test(datasource)) {
    const reason = `Rasters inside a ${datasource.split(':')[0]} file are not read. Save it as a GeoTIFF.`;
    return { source: { kind: 'leftOut', reason }, losses: [] };
  }
  const { style, losses } = qgisRasterStyle(layer);
  const system = firstChild(layer, 'srs')?.getElementsByTagName('authid')[0]?.textContent?.trim() ?? '';
  const path = datasource.split('|')[0].replace(/^\/vsizip\//, '');
  return { source: { kind: 'raster', path, crs: /^EPSG:\d+$/.test(system) ? system : null, style }, losses };
}

function csvSource(datasource: string): LayerSource {
  const path = decoded(datasource.replace(/^file:(\/\/)?/, '').split('?')[0]);
  return { kind: 'file', path, layerName: null };
}

function databaseSource(datasource: string): LayerSource {
  const table = /table=((?:"[^"]*"\.?)+)/.exec(datasource)?.[1].replaceAll('"', '');
  return { kind: 'leftOut', reason: `Database tables are not read${table ? ` (${table})` : ''}.` };
}

function layerSource(layer: Element): LayerSource {
  const provider = childText(layer, 'provider').toLowerCase();
  const datasource = firstChild(layer, 'datasource')?.textContent ?? '';
  switch (provider) {
    case 'ogr':
      return fileSource(datasource);
    case 'delimitedtext':
      return csvSource(datasource);
    case 'wms':
      return wmsProviderSource(datasource);
    case 'wfs':
      return serviceSource(datasource, (pairs, url) => ({
        kind: 'wfs',
        url: withLayerNames(url, 'typenames', [pairs.get('typename') ?? '']),
      }));
    case 'arcgisfeatureserver':
      return serviceSource(datasource, (pairs, url) => ({
        kind: 'arcgisFeatures',
        url: url.replace(/(?<!:)\/{2,}/g, '/'),
        where: pairs.get('sql') || pairs.get('filter') || '1=1',
      }));
    case 'memory':
      return { kind: 'leftOut', reason: 'It is a temporary layer, and the project does not contain its features.' };
    case 'postgres':
    case 'mssql':
    case 'oracle':
    case 'spatialite':
    case 'hana':
      return databaseSource(datasource);
    default:
      return { kind: 'leftOut', reason: `Layers of the QGIS provider ${provider || 'unknown'} are not read.` };
  }
}

function labels(layer: Element): { labelField: string | null; losses: string[] } {
  const labeling = firstChild(layer, 'labeling');
  if (layer.getAttribute('labelsEnabled') !== '1' || !labeling) return { labelField: null, losses: [] };
  if (labeling.getAttribute('type') !== 'simple') {
    return { labelField: null, losses: ['Labels with rules are dropped.'] };
  }
  const textStyle = labeling.getElementsByTagName('text-style')[0];
  const field = textStyle?.getAttribute('fieldName');
  if (!field) return { labelField: null, losses: [] };
  if (textStyle.getAttribute('isExpression') !== '1') return { labelField: field, losses: [] };
  const column = /^\s*"([^"]+)"\s*$/.exec(field)?.[1];
  return column
    ? { labelField: column, losses: [] }
    : { labelField: null, losses: [`The labels are dropped, they are an expression: ${field.trim()}`] };
}

type VectorStyle = Omit<QmlConversion, 'source'>;

function readVectorStyle(layer: Element): { style: VectorStyle | null; losses: string[] } {
  try {
    const style = vectorStyleOf(layer);
    return { style, losses: style.unsupported.map((entry) => `${unsupportedSource(entry)}: ${entry.detail}`) };
  } catch (failure) {
    if (!(failure instanceof UnreadableStyleError)) throw failure;
    return { style: null, losses: [`The style is dropped. ${failure.message}`] };
  }
}

function rasterOpacity(layer: Element): number | null {
  const opacity = layer.getElementsByTagName('rasterrenderer')[0]?.getAttribute('opacity');
  return opacity ? Number(opacity) : null;
}

function readLayer(layer: Element, name: string, isVisible: boolean): GisProjectLayer {
  if (layer.getAttribute('type') !== 'vector') {
    const datasource = firstChild(layer, 'datasource')?.textContent ?? '';
    const isRasterFile = childText(layer, 'provider').toLowerCase() === 'gdal';
    const read = isRasterFile ? rasterSource(layer, datasource) : { source: layerSource(layer), losses: [] };
    return { name, isVisible, ...read, style: plainStyle(), opacity: rasterOpacity(layer), zoomRange: null, labelField: null };
  }
  const read = { name, isVisible, source: layerSource(layer) };
  const { style, losses } = readVectorStyle(layer);
  const label = labels(layer);
  const filter = /\|subset=(.+)$/s.exec(firstChild(layer, 'datasource')?.textContent ?? '')?.[1];
  const joins = childrenNamed(firstChild(layer, 'vectorjoins'), 'join');
  return {
    ...read,
    style: {
      symbology: style?.symbology ?? null,
      color: style?.color ?? null,
      size: style?.size ?? {},
      isHollow: style?.isHollow ?? false,
      losses,
    },
    opacity: style?.opacity ?? null,
    zoomRange: style?.zoomRange ?? null,
    labelField: label.labelField,
    losses: [
      ...label.losses,
      ...(filter ? [`All features are drawn, the project had the filter ${filter}`] : []),
      ...(joins.length > 0 ? ['Joined columns are dropped.'] : []),
    ],
  };
}

interface TreeEntry {
  id: string;
  name: string;
  isVisible: boolean;
}

function treeEntries(group: Element, isGroupVisible: boolean): TreeEntry[] {
  return [...group.children].flatMap((node) => {
    const isVisible = isGroupVisible && node.getAttribute('checked') !== 'Qt::Unchecked';
    if (node.tagName === 'layer-tree-group') return treeEntries(node, isVisible);
    if (node.tagName !== 'layer-tree-layer') return [];
    return [{ id: node.getAttribute('id') ?? '', name: node.getAttribute('name') ?? '', isVisible }];
  });
}

function inDrawingOrder(entries: TreeEntry[], tree: Element): TreeEntry[] {
  const order = firstChild(tree, 'custom-order');
  if (order?.getAttribute('enabled') !== '1') return entries;
  const ids = childrenNamed(order, 'item').map((item) => item.textContent?.trim() ?? '');
  const position = ({ id }: TreeEntry) => (ids.includes(id) ? ids.indexOf(id) : ids.length);
  return [...entries].sort((one, other) => position(one) - position(other));
}

function savedExtent(root: Element): GisProjectMap['extent'] {
  const canvas = firstChild(root, 'mapcanvas');
  const extent = firstChild(canvas, 'extent');
  const crs = canvas?.getElementsByTagName('authid')[0]?.textContent?.trim();
  if (!extent || !crs || !/^(EPSG|ESRI|OGC):/.test(crs)) return null;
  const bounds = ['xmin', 'ymin', 'xmax', 'ymax'].map((name) => Number(childText(extent, name) || Number.NaN));
  return bounds.every(Number.isFinite) ? { bounds: bounds as LayerBounds, crs } : null;
}

export function readQgisProject(text: string, fileName: string): GisProject {
  const root = new DOMParser().parseFromString(text, 'application/xml').documentElement;
  const tree = firstChild(root, 'layer-tree-group');
  const layerList = firstChild(root, 'projectlayers') ?? firstChild(root, 'maplayers');
  if (!['qgis', 'qlr'].includes(root.tagName) || !tree || !layerList) {
    throw new Error('It is not a QGIS project or layer file.');
  }
  const elements = new Map(childrenNamed(layerList, 'maplayer').map((layer) => [childText(layer, 'id'), layer]));
  const layers = inDrawingOrder(treeEntries(tree, true), tree).flatMap(({ id, name, isVisible }) => {
    const element = elements.get(id);
    return element ? [readLayer(element, name || childText(element, 'layername'), isVisible)] : [];
  });
  const version = root.getAttribute('version');
  const title = childText(root, 'title') || fileName;
  return { program: version ? `QGIS ${version}` : 'QGIS', maps: [{ name: title, layers, extent: savedExtent(root) }] };
}
