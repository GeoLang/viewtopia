import { zoomRangeOfScales } from '../symbology/qmlStyle';
import { asNumber, asObject, asObjects, asText, esriExtent, labelColumn, restStyle, type Json } from './esriRenderer';
import { plainStyle, type GisProject, type GisProjectLayer, type LayerSource } from './gisProject';

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function webMapRoot(given: unknown): Json | null {
  const document = asObject(given);
  const root = asObject(document?.itemData) ?? document;
  return root && Array.isArray(root.operationalLayers) ? root : null;
}

export const isWebMap = (text: string) => text.includes('"operationalLayers"') && webMapRoot(parsed(text)) !== null;

function layerSource(layer: Json): LayerSource {
  const url = asText(layer.url)?.replace(/\/$/, '');
  const where = asText(asObject(layer.layerDefinition)?.definitionExpression) ?? '1=1';
  if (layer.featureCollection) return { kind: 'leftOut', reason: 'Features saved inside the web map are not read.' };
  if (!url) return { kind: 'leftOut', reason: 'The web map has no address for this layer.' };
  switch (layer.layerType) {
    case 'ArcGISFeatureLayer':
      return { kind: 'arcgisFeatures', url, where };
    case 'ArcGISTiledMapServiceLayer':
      return { kind: 'tiles', type: 'xyz', url: `${url}/tile/{z}/{y}/{x}` };
    case 'WebTiledLayer':
      return { kind: 'tiles', type: 'xyz', url: tileTemplate(asText(layer.templateUrl) ?? url) };
    case 'WMS': {
      const names = (layer.visibleLayers as string[] | undefined) ?? asObjects(layer.layers).map(({ name }) => String(name));
      const separator = url.includes('?') ? '&' : '?';
      return { kind: 'tiles', type: 'wms', url: `${url}${separator}layers=${encodeURIComponent(names.join(','))}` };
    }
    case 'ArcGISMapServiceLayer':
      return { kind: 'leftOut', reason: 'Map image services are not read.' };
    default:
      return { kind: 'leftOut', reason: `Layers of the type ${String(layer.layerType)} are not read.` };
  }
}

const tileTemplate = (url: string) =>
  url.replace(/\{level\}/gi, '{z}').replace(/\{row\}/gi, '{y}').replace(/\{col\}/gi, '{x}');

function readLayer(layer: Json, isParentVisible: boolean): GisProjectLayer[] {
  const isVisible = isParentVisible && layer.visibility !== false;
  if (layer.layerType === 'GroupLayer') return topFirst(layer.layers, isVisible);
  const definition = asObject(layer.layerDefinition);
  const drawing = asObject(definition?.drawingInfo);
  const layerOpacity = asNumber(layer.opacity) ?? 1;
  const isVector = layer.layerType === 'ArcGISFeatureLayer';
  const drawn = drawing?.renderer ? restStyle(asObject(drawing.renderer)) : null;
  const [labelClass] = asObjects(drawing?.labelingInfo);
  const expression = asText(asObject(labelClass?.labelExpressionInfo)?.expression) ?? asText(labelClass?.labelExpression);
  const label = labelColumn(layer.showLabels === true ? expression : null);
  return [
    {
      name: asText(layer.title) ?? asText(layer.id) ?? 'Layer',
      isVisible,
      source: layerSource(layer),
      style: isVector ? (drawn?.style ?? null) : plainStyle(),
      opacity: layerOpacity * (drawn?.alpha ?? 1),
      zoomRange: zoomRangeOfScales(
        asNumber(layer.minScale) ?? asNumber(definition?.minScale),
        asNumber(layer.maxScale) ?? asNumber(definition?.maxScale),
      ),
      labelField: label.labelField,
      losses: label.losses,
    },
  ];
}

// a web map lists its bottom layer first
const topFirst = (layers: unknown, isVisible: boolean) =>
  asObjects(layers)
    .reverse()
    .flatMap((layer) => readLayer(layer, isVisible));

export function webMapProject(document: unknown, name: string): GisProject {
  const root = webMapRoot(document);
  if (!root) throw new Error('It is not an ArcGIS web map.');
  const viewpoint = asObject(asObject(root.initialState)?.viewpoint);
  const map = {
    name,
    layers: topFirst(root.operationalLayers, true),
    extent: esriExtent(viewpoint?.targetGeometry),
  };
  return { program: 'ArcGIS Online', maps: [map] };
}

export const readWebMap = (text: string, fileName: string) => webMapProject(parsed(text), fileName);
