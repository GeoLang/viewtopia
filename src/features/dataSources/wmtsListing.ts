import { setParam } from '../../store/ogcLayers';
import { childElement, childElements, childText, elementText, serviceOperation, owsBounds, providerName } from './capabilities';
import { isWebMercator, mercatorLevels, type MercatorLevels, type TileLevel } from './mercatorTiles';
import { addListedService } from './ogcService';
import type { ServiceListing, ServiceRow, ServiceRowAction } from './serviceListing';

// a WMTS scale counts pixels of 0.28 mm
const METRES_PER_PIXEL_AT_SCALE_ONE = 0.00028;
const IMAGE_FORMATS = ['image/png', 'image/webp', 'image/jpeg', 'image/jpg', 'image/gif'];

interface MatrixSet {
  id: string;
  crs: string;
  levels: TileLevel[];
}

interface DrawableSet {
  id: string;
  levels: MercatorLevels;
}

function matrixSet(element: Element): MatrixSet {
  const levels = childElements(element, 'TileMatrix').map((matrix) => {
    const [left, top] = childText(matrix, 'TopLeftCorner').split(' ').map(Number);
    return {
      id: childText(matrix, 'Identifier'),
      resolution: Number(childText(matrix, 'ScaleDenominator')) * METRES_PER_PIXEL_AT_SCALE_ONE,
      tileSize: Number(childText(matrix, 'TileWidth')),
      left,
      top,
    };
  });
  return { id: childText(element, 'Identifier'), crs: childText(element, 'SupportedCRS'), levels };
}

function limitedLevels(link: Element, levels: TileLevel[]): TileLevel[] {
  const limits = childElement(link, 'TileMatrixSetLimits');
  if (!limits) return levels;
  const ids = childElements(limits, 'TileMatrixLimits').map((limit) => childText(limit, 'TileMatrix'));
  return levels.filter(({ id }) => ids.includes(id));
}

function drawableSet(layer: Element, sets: Map<string, MatrixSet>): DrawableSet | { problem: string } {
  const linked = childElements(layer, 'TileMatrixSetLink').flatMap((link) => {
    const set = sets.get(childText(link, 'TileMatrixSet'));
    return set ? [{ ...set, levels: limitedLevels(link, set.levels) }] : [];
  });
  const mercator = linked.filter(({ crs }) => isWebMercator(crs));
  if (mercator.length === 0) {
    const systems = [...new Set(linked.map(({ crs }) => crs))].join(', ');
    return { problem: `Its tiles are not in web Mercator (EPSG:3857), only in ${systems || 'an unknown system'}.` };
  }
  const usable = mercator.flatMap(({ id, levels }) => {
    const read = mercatorLevels(levels);
    return read ? [{ id, levels: read }] : [];
  });
  if (usable.length === 0) return { problem: 'Its tiles do not follow the zoom levels of the map.' };
  return usable.reduce((best, set) => (set.levels.highest > best.levels.highest ? set : best));
}

function defaultStyle(layer: Element): string {
  const styles = childElements(layer, 'Style');
  return childText(styles.find((style) => style.getAttribute('isDefault') === 'true') ?? styles[0], 'Identifier');
}

function dimensions(layer: Element): [name: string, value: string][] {
  return childElements(layer, 'Dimension').map((dimension) => [
    childText(dimension, 'Identifier'),
    childText(dimension, 'Default') || childText(dimension, 'Value'),
  ]);
}

function requestAddress(root: Element): string | null {
  const operation = serviceOperation(root, 'GetTile');
  const gets = [...(operation?.getElementsByTagNameNS('*', 'Get') ?? [])];
  const byParameters = gets.find((get) => {
    const encodings = [...get.getElementsByTagNameNS('*', 'Value')].map(elementText);
    return encodings.length === 0 || encodings.includes('KVP');
  });
  return byParameters?.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ?? null;
}

interface TileRequest {
  layerName: string;
  style: string;
  set: DrawableSet;
  format: string;
  values: [name: string, value: string][];
}

function parameterTemplate(address: string, { layerName, style, set, format, values }: TileRequest): string {
  const [base, query] = address.split('?');
  const parameters = new URLSearchParams(query ?? '');
  const stated = [
    ['service', 'WMTS'],
    ['request', 'GetTile'],
    ['version', '1.0.0'],
    ['layer', layerName],
    ['style', style],
    ['format', format],
    ['tilematrixset', set.id],
    ...values.map(([name, value]) => [name.toLowerCase(), value]),
  ];
  for (const [name, value] of stated) setParam(parameters, name, value);
  const prefix = encodeURIComponent(set.levels.prefix);
  return `${base}?${parameters}&tilematrix=${prefix}{TileMatrix}&tilerow={TileRow}&tilecol={TileCol}`;
}

function pathTemplate(template: string, { style, set, values }: TileRequest): string {
  const known = new Map([['style', style], ['tilematrixset', set.id], ...values.map(([name, value]) => [name.toLowerCase(), value] as const)]);
  return template.replace(/\{([^}]+)\}/g, (placeholder, name: string) => {
    if (name.toLowerCase() === 'tilematrix') return `${set.levels.prefix}{TileMatrix}`;
    return known.get(name.toLowerCase()) ?? placeholder;
  });
}

function wmtsAction(address: string, root: Element, layer: Element, sets: Map<string, MatrixSet>): ServiceRowAction {
  const set = drawableSet(layer, sets);
  if ('problem' in set) return { notDrawable: set.problem };
  const formats = childElements(layer, 'Format').map(elementText);
  const format = IMAGE_FORMATS.find((wanted) => formats.includes(wanted));
  if (!format) return { notDrawable: `Its tiles are ${formats.join(', ') || 'in an unknown format'}, and only images are drawn.` };
  const layerName = childText(layer, 'Identifier');
  const request: TileRequest = { layerName, style: defaultStyle(layer), set, format, values: dimensions(layer) };
  const template = childElements(layer, 'ResourceURL')
    .find((resource) => resource.getAttribute('resourceType') === 'tile' && resource.getAttribute('format') === format)
    ?.getAttribute('template');
  const parameters = requestAddress(root);
  if (!template && !parameters) return { notDrawable: 'The service gives no address for its tiles.' };
  const tiles = template ? pathTemplate(template, request) : parameterTemplate(parameters ?? '', request);
  return {
    addToMap: (credit) =>
      addListedService({
        name: childText(layer, 'Title') || layerName,
        type: 'wmts',
        // servers behind a proxy can give http addresses, which https pages may not load
        url: address.startsWith('https:') ? tiles.replace(/^http:/, 'https:') : tiles,
        attribution: credit ?? providerName(root),
        bounds: owsBounds(layer),
        tileZooms: { lowest: set.levels.lowest, highest: set.levels.highest },
      }),
  };
}

export function wmtsListing(address: string, root: Element): ServiceListing {
  const contents = childElement(root, 'Contents') ?? root;
  const sets = new Map(childElements(contents, 'TileMatrixSet').map(matrixSet).map((set) => [set.id, set]));
  return {
    title: childText(childElement(root, 'ServiceIdentification'), 'Title') || 'WMTS',
    rows: childElements(contents, 'Layer').map((layer): ServiceRow => {
      const name = childText(layer, 'Identifier');
      return { title: childText(layer, 'Title') || name, name, group: null, kind: 'WMTS', action: wmtsAction(address, root, layer, sets) };
    }),
  };
}
