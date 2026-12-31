import { urlParam } from '../../store/ogcLayers';
import { importUrlIntoViewer } from '../dataSources/importIntoViewer';
import { listService, type ServiceRow } from '../dataSources/serviceListing';
import type { CatalogueRecord, RecordLink } from './cswRecords';
import { requireBrowserSize, type AddedToMap, type OpenDataFile } from './openData';

const SERVICES: { label: string; names: RegExp }[] = [
  { label: 'WMS', names: /\bwms(server)?\b|web map service/i },
  { label: 'WMTS', names: /\bwmts\b|web map tile service/i },
  { label: 'WFS', names: /\bwfs(server)?\b|web feature service/i },
];
const FILE_LABELS: Record<string, string> = { '.geojson': 'GeoJSON', '.gpkg': 'GeoPackage', '.kml': 'KML' };
const ZIP_CONTENTS: { label: string; names: RegExp }[] = [
  { label: 'GeoPackage', names: /gpkg|geopackage/i },
  { label: 'Shapefile', names: /shp|shape/i },
];
const ARCGIS_SERVICE = /\/rest\/services\/.+\/(Map|Feature)Server(\/\d+)?\/?$/i;
// a WMS draws a layer of any size, and an ArcGIS service often has several layers
const SERVICE_ORDER = ['WMS', 'WMTS', 'WFS', 'ArcGIS MapServer', 'ArcGIS FeatureServer'];
const LONGEST_LICENCE = 200;

// a search asks for records with one of these words, because most records have no link the map can draw
export const LINK_WORDS = ['wms', 'wfs', 'wmts', 'mapserver', 'featureserver', 'geojson', 'gpkg', 'kml', 'shp', 'shape'];

function recordCredit({ publisher, licence }: CatalogueRecord, pageUrl: string): string {
  const shortLicence = licence && licence.length > LONGEST_LICENCE ? `${licence.slice(0, LONGEST_LICENCE)}…` : licence;
  return [publisher, shortLicence, pageUrl].filter(Boolean).join('\n');
}

const isDrawable = ({ action }: ServiceRow) => 'addToMap' in action;

function namedRow(rows: ServiceRow[], layerName: string): ServiceRow | undefined {
  const named = rows.filter(({ name, title }) => name === layerName || name.split(':').at(-1) === layerName || title === layerName);
  return named.find(isDrawable) ?? named[0];
}

async function addServiceLayer(address: string, layerName: string, credit: string): Promise<AddedToMap> {
  const { rows } = await listService(address);
  const row = namedRow(rows, layerName) ?? (rows.length === 1 ? rows[0] : undefined);
  if (!row || 'opensAddress' in row.action) return { serviceToOpen: { address, credit } };
  if ('notDrawable' in row.action) throw new Error(row.action.notDrawable);
  return { text: await row.action.addToMap(credit), failed: false };
}

interface LinkedFile extends OpenDataFile {
  key: string;
}

interface LinkedService extends LinkedFile {
  kind: string;
}

interface LinkedAddress {
  kind: string;
  address: string;
}

function linkedService({ url, protocol }: RecordLink): LinkedAddress | null {
  const path = url.split('?')[0];
  const arcgisType = ARCGIS_SERVICE.exec(path)?.[1].toLowerCase();
  if (arcgisType) return { kind: arcgisType === 'map' ? 'ArcGIS MapServer' : 'ArcGIS FeatureServer', address: path };
  const stated = urlParam(url, ['service']);
  const found = SERVICES.find(({ names }) => names.test(stated ?? `${protocol} ${path}`));
  if (!found) return null;
  return { kind: found.label, address: stated ? url : `${url}${url.includes('?') ? '&' : '?'}service=${found.label}` };
}

function serviceFile(link: RecordLink, credit: string): LinkedService | null {
  const service = linkedService(link);
  if (!service) return null;
  const { kind, address } = service;
  const layerName = urlParam(link.url, ['layers', 'layer', 'typenames', 'typename']) ?? link.name;
  return {
    kind,
    key: `${kind} ${address.split('?')[0].toLowerCase()} ${layerName}`,
    label: layerName ? `${kind}: ${layerName}` : kind,
    addToMap: () => addServiceLayer(address, layerName, credit),
  };
}

function vectorFile({ url, protocol, name, description }: RecordLink, title: string, credit: string): LinkedFile | null {
  const fileName = url.split('?')[0].split('/').at(-1) ?? '';
  const extension = /\.\w+$/.exec(fileName)?.[0].toLowerCase() ?? '';
  const label =
    extension === '.zip'
      ? ZIP_CONTENTS.find(({ names }) => names.test(`${protocol} ${name} ${description} ${fileName}`))?.label
      : FILE_LABELS[extension];
  if (!label) return null;
  return {
    key: url,
    label: name ? `${label}: ${name}` : label,
    addToMap: async () => {
      const { headers } = await fetch(url, { method: 'HEAD' });
      requireBrowserSize(Number(headers.get('content-length')));
      return importUrlIntoViewer(url, `${title.replaceAll('/', ' ')}${extension}`, (layer) => ({ ...layer, name: title, attribution: credit }));
    },
  };
}

export function linkedFiles(record: CatalogueRecord, pageUrl: string): OpenDataFile[] {
  const credit = recordCredit(record, pageUrl);
  // pages on https may read no address on http
  const links = record.links.map((link) => ({ ...link, url: link.url.replace(/^http:/, 'https:') })).filter(({ url }) => URL.canParse(url));
  const services = links.map((link) => serviceFile(link, credit)).filter((file) => file !== null);
  const files = links.map((link) => vectorFile(link, record.title, credit)).filter((file) => file !== null);
  const found: LinkedFile[] = [...services.sort((one, other) => SERVICE_ORDER.indexOf(one.kind) - SERVICE_ORDER.indexOf(other.kind)), ...files];
  return found.filter(({ key }, at) => found.findIndex((other) => other.key === key) === at);
}
