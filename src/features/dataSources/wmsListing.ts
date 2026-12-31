import { absolute } from '../../lib/platformToken';
import type { LayerBounds } from '../../hooks/agentLayerBounds';
import { wmsLayerAttribution } from '../attribution/serviceAttribution';
import { childElement, childElements, childText, elementText, usableBounds } from './capabilities';
import { addListedService } from './ogcService';
import type { ServiceListing, ServiceRow, ServiceRowAction } from './serviceListing';

const parentLayer = ({ parentElement }: Element) => (parentElement?.localName === 'Layer' ? parentElement : null);

// a layer inherits the systems and the box of the layers around it
function coordinateSystems(layer: Element): string[] {
  const stated = [...childElements(layer, 'CRS'), ...childElements(layer, 'SRS')].flatMap((element) => elementText(element).split(' '));
  const parent = parentLayer(layer);
  return parent ? [...stated, ...coordinateSystems(parent)] : stated;
}

function wmsBounds(layer: Element): LayerBounds | undefined {
  const box = childElement(layer, 'EX_GeographicBoundingBox');
  const older = childElement(layer, 'LatLonBoundingBox');
  const edges = box
    ? ['westBoundLongitude', 'southBoundLatitude', 'eastBoundLongitude', 'northBoundLatitude'].map((edge) => childText(box, edge))
    : ['minx', 'miny', 'maxx', 'maxy'].map((edge) => older?.getAttribute(edge) ?? '');
  const parent = parentLayer(layer);
  if (edges.every((edge) => edge !== '')) return usableBounds(edges.map(Number));
  return parent ? wmsBounds(parent) : undefined;
}

function groupTitle(layer: Element): string | null {
  const parent = parentLayer(layer);
  // the outermost layer has the title of the service
  if (!parent || !parentLayer(parent)) return null;
  return [groupTitle(parent), childText(parent, 'Title')].filter(Boolean).join(' / ');
}

const REQUEST_PARAMETERS = [
  'service', 'version', 'request', 'layers', 'styles', 'format', 'transparent', 'srs', 'crs', 'bbox', 'width', 'height',
];

export function layerAddress(address: string, parameters: Record<string, string>): string {
  const [base, query] = absolute(address).split('?');
  const kept = [...new URLSearchParams(query ?? '')].filter(([key]) => !REQUEST_PARAMETERS.includes(key.toLowerCase()));
  return `${base}?${new URLSearchParams([...kept, ...Object.entries(parameters)])}`;
}

function wmsRow(address: string, version: string | null, layer: Element): ServiceRow {
  const name = childText(layer, 'Name');
  const title = childText(layer, 'Title') || name;
  const isMercator = coordinateSystems(layer).includes('EPSG:3857');
  const action: ServiceRowAction = isMercator
    ? {
        addToMap: (credit) =>
          addListedService({
            name: title,
            type: 'wms',
            url: layerAddress(address, { layers: name, ...(version === '1.3.0' ? { version } : {}) }),
            attribution: credit ?? (wmsLayerAttribution(layer) || undefined),
            bounds: wmsBounds(layer),
          }),
      }
    : { notDrawable: 'The service does not draw it in web Mercator (EPSG:3857).' };
  return { title, name, group: groupTitle(layer), kind: 'WMS', action };
}

export function wmsListing(address: string, root: Element): ServiceListing {
  const named = [...root.getElementsByTagNameNS('*', 'Layer')].filter((layer) => childText(layer, 'Name') !== '');
  return {
    title: childText(childElement(root, 'Service'), 'Title') || 'WMS',
    rows: named.map((layer) => wmsRow(address, root.getAttribute('version'), layer)),
  };
}
