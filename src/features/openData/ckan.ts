import type { ImportStatus } from '../../lib/importFiles';
import { importUrlIntoViewer } from '../dataSources/importIntoViewer';
import { BROWSER_IMPORT_LIMIT_BYTES, formatBytes } from '../tilesets/api';
import { asNumber, asObject, asObjects, asText, type Json } from '../gisProject/esriRenderer';
import { serviceLayer } from '../gisProject/portalItem';
import { useGisProjectStore } from '../gisProject/store';
import { plainText, portalJson, type OpenDataFile, type OpenDataPage, type OpenDataset } from './openData';

const PAGE_SIZE = 20;

export interface CkanPortal {
  name: string;
  address: string;
  // where people read about its datasets, when that is not the address
  website?: string;
  // the host whose files are read through the address
  forwardedHost?: string;
}

interface FileFormat {
  label: string;
  // as ckan portals write them, compared in lower case
  names: string[];
  extension: string | null;
}

// the first format of a dataset is the one that is offered first
const FILE_FORMATS: FileFormat[] = [
  { label: 'GeoJSON', names: ['geojson'], extension: '.geojson' },
  { label: 'ArcGIS layer', names: ['esri rest', 'arcgis geoservices rest api', 'arcgis_rest'], extension: null },
  { label: 'GeoPackage', names: ['gpkg', 'geopackage'], extension: '.gpkg' },
  { label: 'Shapefile', names: ['shp', 'shapefile'], extension: '.zip' },
  { label: 'KML', names: ['kml'], extension: '.kml' },
];
// european portals write a format as an address in this list
const EUROPEAN_FORMATS = 'http://publications.europa.eu/resource/authority/file-type/';
const ARCGIS_LAYER = /\/(Feature|Map)Server\/\d+\/?$/i;
const ZIP_FILE = /\.zip$/i;
const SHAPEFILE_PART = /\.(shp|shx|dbf|prj|cpg)$/i;

// portals with several languages write { en: …, fr: … } in place of a text
function textIn(value: unknown): string | null {
  const translations = asObject(value);
  if (!translations) return asText(value);
  return asText(translations.en) ?? Object.values(translations).map(asText).find((text) => text !== null) ?? null;
}

async function addArcgisLayer(name: string, url: string): Promise<ImportStatus> {
  const layer = serviceLayer(name, { kind: 'arcgisFeatures', url, where: '1=1' });
  await useGisProjectStore.getState().open({ program: 'ArcGIS', maps: [{ name, layers: [layer], extent: null }] }, []);
  return { text: `${name}: opened, the report says what was drawn`, failed: false };
}

const tooLarge = (size: number) =>
  `the file has ${formatBytes(size)}, and at most ${formatBytes(BROWSER_IMPORT_LIMIT_BYTES)} are read from a portal. Download it by the title of the dataset, and drop it on the map to have it tiled on the server.`;

function readableFiles({ address, forwardedHost }: CkanPortal, title: string, attribution: string, resources: Json[]): OpenDataFile[] {
  const addresses = new Set<string>();
  return FILE_FORMATS.flatMap(({ label, names, extension }) =>
    resources.flatMap((resource): OpenDataFile[] => {
      const url = asText(resource.url)?.replace(/^http:/, 'https:');
      const format = String(resource.format).replace(EUROPEAN_FORMATS, '').toLowerCase();
      if (!url || !names.includes(format) || addresses.has(url)) return [];
      if (extension === null && !ARCGIS_LAYER.test(url)) return [];
      if (extension === '.zip' && SHAPEFILE_PART.test(url)) return [];
      addresses.add(url);
      const name = textIn(resource.name) ?? title;
      const readUrl = forwardedHost ? url.replace(forwardedHost, address) : url;
      const size = Number(resource.size);
      const addToMap = async () => {
        if (size > BROWSER_IMPORT_LIMIT_BYTES) throw new Error(tooLarge(size));
        return extension === null
          ? addArcgisLayer(title, url.replace(/\/$/, ''))
          : importUrlIntoViewer(readUrl, `${title.replaceAll('/', ' ')}${ZIP_FILE.test(url) ? '.zip' : extension}`, (layer) => ({ ...layer, name: title, attribution }));
      };
      return [{ label: `${label}: ${name}${size > 0 ? `, ${formatBytes(size)}` : ''}`, addToMap }];
    }),
  );
}

export async function searchCkan(portal: CkanPortal, words: string, page: number): Promise<OpenDataPage> {
  const offset = page * PAGE_SIZE;
  // ckan compares formats by case
  const formats = FILE_FORMATS.flatMap(({ names }) => names)
    .flatMap((name) => [name, name.toUpperCase(), `${EUROPEAN_FORMATS}${name.toUpperCase()}`])
    .concat('GeoJSON', 'ESRI REST', 'ArcGIS GeoServices REST API')
    .map((name) => `"${name}"`);
  const parameters = new URLSearchParams({
    q: words,
    fq: `res_format:(${[...new Set(formats)].join(' OR ')})`,
    rows: String(PAGE_SIZE),
    start: String(offset),
  });
  const answer = asObject(asObject(await portalJson(`${portal.address}/api/3/action/package_search?${parameters}`))?.result);
  const datasets = asObjects(answer?.results).flatMap((entry): OpenDataset[] => {
    const title = textIn(entry.title) ?? 'Untitled';
    const publisher = textIn(asObject(entry.organization)?.title);
    const files = readableFiles(portal, title, publisher ?? portal.name, asObjects(entry.resources));
    if (files.length === 0) return [];
    const id = String(entry.name);
    return [
      {
        id: `${portal.name}/${id}`,
        title,
        publisher,
        place: portal.name,
        summary: plainText(textIn(entry.notes) ?? textIn(entry.description)),
        pageUrl: `${portal.website ?? portal.address}/dataset/${id}`,
        files,
      },
    ];
  });
  return { datasets, hasMore: offset + PAGE_SIZE < (asNumber(answer?.count) ?? 0) };
}
