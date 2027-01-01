import type { ViewBounds } from '../../lib/viewBounds';
import { asNumber, asObject, asObjects, asText, type Json } from '../gisProject/esriRenderer';
import { MOST_FEATURES } from '../gisProject/arcgisFeatures';
import { addRowsToMap } from './addRows';
import { plainText, portalJson, type OpenDataPage, type OpenDataset } from './openData';

const CATALOGUE = 'https://api.us.socrata.com/api/catalog/v1';
const PAGE_SIZE = 20;
const PLACE_TYPES = ['point', 'multipoint', 'line', 'multiline', 'polygon', 'multipolygon', 'location'];
const isPlaceType = (type: unknown) => PLACE_TYPES.includes(String(type).toLowerCase());

function insideBounds(column: Json, { west, south, east, north }: ViewBounds): string {
  const name = String(column.fieldName);
  // intersects() refuses columns of the old location type
  if (column.dataTypeName === 'location') return `within_box(${name}, ${north}, ${west}, ${south}, ${east})`;
  const corners = [
    [west, south],
    [east, south],
    [east, north],
    [west, north],
    [west, south],
  ];
  return `intersects(${name}, 'POLYGON((${corners.map((corner) => corner.join(' ')).join(',')}))')`;
}

async function addSocrataDataset(domain: string, id: string) {
  const description = asObject(await portalJson(`https://${domain}/api/views/${id}.json`));
  const name = asText(description?.name) ?? id;
  const column = asObjects(description?.columns).find(({ dataTypeName }) => isPlaceType(dataTypeName));
  if (!column) throw new Error(`${name} has no column with places.`);
  const where = (bounds: ViewBounds | null) =>
    [`${String(column.fieldName)} IS NOT NULL`, ...(bounds ? [insideBounds(column, bounds)] : [])].join(' AND ');
  const resource = `https://${domain}/resource/${id}`;
  return addRowsToMap({
    name,
    attribution: asText(description?.attribution) ?? domain,
    count: async (bounds) => {
      const parameters = new URLSearchParams({ $select: 'count(*) as total', $where: where(bounds) });
      const [row] = asObjects(await portalJson(`${resource}.json?${parameters}`));
      return Number(row.total);
    },
    geojsonUrl: (bounds) =>
      `${resource}.geojson?${new URLSearchParams({ $where: where(bounds), $limit: String(MOST_FEATURES) })}`,
  });
}

function socrataDataset(result: Json): OpenDataset | null {
  const resource = asObject(result.resource);
  const domain = asText(asObject(result.metadata)?.domain);
  if (!resource || !domain) return null;
  const columnTypes = Array.isArray(resource.columns_datatype) ? resource.columns_datatype : [];
  const parents = Array.isArray(resource.parent_fxf) ? resource.parent_fxf : [];
  // the rows of a socrata map have no places, they are in the dataset the map draws
  const id = resource.type === 'map' ? asText(parents[0]) : columnTypes.some(isPlaceType) ? asText(resource.id) : null;
  if (!id) return null;
  return {
    id: `${domain}/${id}`,
    title: asText(resource.name) ?? 'Untitled',
    publisher: asText(resource.attribution),
    place: domain,
    summary: plainText(asText(resource.description)),
    pageUrl: asText(result.permalink) ?? `https://${domain}/d/${id}`,
    files: [{ label: 'Rows', addToMap: () => addSocrataDataset(domain, id) }],
  };
}

// without a domain the datasets of every portal are searched
export async function searchSocrata(words: string, page: number, domain?: string): Promise<OpenDataPage> {
  const offset = page * PAGE_SIZE;
  const parameters = new URLSearchParams({
    q: words,
    only: 'map,dataset',
    limit: String(PAGE_SIZE),
    offset: String(offset),
    ...(domain ? { domains: domain } : {}),
  });
  const answer = asObject(await portalJson(`${CATALOGUE}?${parameters}`));
  return {
    datasets: asObjects(answer?.results)
      .map(socrataDataset)
      .filter((dataset) => dataset !== null),
    hasMore: offset + PAGE_SIZE < (asNumber(answer?.resultSetSize) ?? 0),
  };
}
