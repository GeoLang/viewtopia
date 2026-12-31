import type { ViewBounds } from '../../lib/viewBounds';
import { childElement, childElements, childText, elementText, serviceOperation } from '../dataSources/capabilities';
import { withScheme } from '../dataSources/serviceListing';
import { linkedFiles, LINK_WORDS } from './cswLinks';
import { dublinCoreRecord, isoRecord, type CatalogueRecord } from './cswRecords';
import { plainText, type OpenDataPage, type OpenDataset } from './openData';

const DUBLIN_CORE = 'http://www.opengis.net/cat/csw/2.0.2';
const ISO_19139 = 'http://www.isotc211.org/2005/gmd';
const PAGE_SIZE = 20;
const CSW_PARAMETERS = ['service', 'version', 'request', 'acceptversions'];

type ConstraintLanguage = 'CQL_TEXT' | 'FILTER';

export interface CswServer {
  name: string;
  address: string;
  constraintLanguage: ConstraintLanguage;
  hasIsoRecords: boolean;
  searchesMapView: boolean;
}

interface CswSearch {
  words: string[];
  bounds: ViewBounds | null;
}

function escapedXml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function filterWord(word: string): string {
  return `<PropertyIsLike wildCard="*" singleChar="?" escapeChar="!"><PropertyName>csw:AnyText</PropertyName><Literal>*${escapedXml(word)}*</Literal></PropertyIsLike>`;
}

function filterBounds({ west, south, east, north }: ViewBounds): string {
  return `<BBOX><PropertyName>ows:BoundingBox</PropertyName><gml:Envelope srsName="urn:ogc:def:crs:OGC:1.3:CRS84"><gml:lowerCorner>${west} ${south}</gml:lowerCorner><gml:upperCorner>${east} ${north}</gml:upperCorner></gml:Envelope></BBOX>`;
}

// geonetwork servers answer HTTP 500 or refuse a filter in XML, and pycsw refuses CQL
const CONSTRAINTS: Record<ConstraintLanguage, (search: CswSearch) => string> = {
  CQL_TEXT: ({ words, bounds }) => {
    const like = (word: string) => `csw:AnyText LIKE '*${word.replaceAll("'", "''")}*'`;
    return [
      ...words.map(like),
      `(${LINK_WORDS.map(like).join(' OR ')})`,
      ...(bounds ? [`BBOX(ows:BoundingBox,${bounds.west},${bounds.south},${bounds.east},${bounds.north})`] : []),
    ].join(' AND ');
  },
  FILTER: ({ words, bounds }) =>
    [
      '<Filter xmlns="http://www.opengis.net/ogc" xmlns:gml="http://www.opengis.net/gml"><And>',
      ...words.map(filterWord),
      `<Or>${LINK_WORDS.map(filterWord).join('')}</Or>`,
      ...(bounds ? [filterBounds(bounds)] : []),
      '</And></Filter>',
    ].join(''),
};

async function cswAnswer(address: string, parameters: Record<string, string>): Promise<Element> {
  const [base, query] = address.split('?');
  const all = new URLSearchParams([...new URLSearchParams(query), ['service', 'CSW'], ['version', '2.0.2'], ...Object.entries(parameters)]);
  const response = await fetch(`${base}?${all}`);
  if (!response.ok) throw new Error(`The catalogue server answered HTTP ${response.status}.`);
  const root = new DOMParser().parseFromString(await response.text(), 'text/xml').documentElement;
  if (root.localName === 'ExceptionReport') {
    throw new Error(`The catalogue server refused: ${elementText(root.getElementsByTagNameNS('*', 'ExceptionText')[0])}`);
  }
  return root;
}

async function searchResults(server: CswServer, search: CswSearch, page: number): Promise<Element> {
  const answer = await cswAnswer(server.address, {
    request: 'GetRecords',
    typeNames: 'csw:Record',
    resultType: 'results',
    elementSetName: 'full',
    outputSchema: server.hasIsoRecords ? ISO_19139 : DUBLIN_CORE,
    startPosition: String(page * PAGE_SIZE + 1),
    maxRecords: String(PAGE_SIZE),
    constraintLanguage: server.constraintLanguage,
    constraint_language_version: '1.1.0',
    constraint: CONSTRAINTS[server.constraintLanguage](search),
  });
  const results = childElement(answer, 'SearchResults');
  if (!results) throw new Error('The address does not answer the searches of a catalogue server (CSW 2.0.2).');
  return results;
}

const matchedRecords = (results: Element) => Number(results.getAttribute('numberOfRecordsMatched'));

function recordPage(address: string, id: string): string {
  // geonetwork has its pages for people next to the address for programs
  const geonetwork = /^(.*\/srv\/\w+)\/csw$/i.exec(address)?.[1];
  if (geonetwork) return `${geonetwork}/catalog.search#/metadata/${encodeURIComponent(id)}`;
  const parameters = new URLSearchParams({ service: 'CSW', version: '2.0.2', request: 'GetRecordById', elementSetName: 'full', id });
  return `${address}${address.includes('?') ? '&' : '?'}${parameters}`;
}

function recordDataset(server: CswServer, record: CatalogueRecord): OpenDataset | null {
  const pageUrl = recordPage(server.address, record.id);
  const files = linkedFiles(record, pageUrl);
  if (files.length === 0) return null;
  const { id, title, publisher, licence, summary } = record;
  return { id: `${server.address}/${id}`, title, publisher, place: server.name, summary: plainText(summary), licence, pageUrl, files };
}

// both kinds of wildcard characters of CQL
const searchWords = (words: string) => words.replace(/[*%]/g, ' ').split(/\s+/).filter(Boolean);

export async function searchCsw(server: CswServer, words: string, page: number, bounds: ViewBounds | null): Promise<OpenDataPage> {
  const results = await searchResults(server, { words: searchWords(words), bounds }, page);
  const records = [...results.children].map(server.hasIsoRecords ? isoRecord : dublinCoreRecord);
  return {
    datasets: records.map((record) => recordDataset(server, record)).filter((dataset) => dataset !== null),
    hasMore: (page + 1) * PAGE_SIZE < matchedRecords(results),
  };
}

function cswAddress(pasted: string): string {
  const [base, query] = withScheme(pasted).split('?');
  const kept = [...new URLSearchParams(query)].filter(([key]) => !CSW_PARAMETERS.includes(key.toLowerCase()));
  return kept.length === 0 ? base : `${base}?${new URLSearchParams(kept)}`;
}

const WORD_IN_NO_RECORD = 'qzxvwkjh';

async function workingLanguage(server: Omit<CswServer, 'constraintLanguage'>): Promise<ConstraintLanguage> {
  const refusals: unknown[] = [];
  for (const constraintLanguage of ['CQL_TEXT', 'FILTER'] as const) {
    try {
      const results = await searchResults({ ...server, constraintLanguage }, { words: [WORD_IN_NO_RECORD], bounds: null }, 0);
      if (matchedRecords(results) === 0) return constraintLanguage;
    } catch (failure) {
      refusals.push(failure);
    }
  }
  // esri's geoportal server gives every record for a search in an address
  throw refusals[1] ?? new Error('The server ignores the words of a search, so it cannot be searched here.');
}

export async function openCswServer(pasted: string): Promise<CswServer> {
  const address = cswAddress(pasted);
  const capabilities = await cswAnswer(address, { request: 'GetCapabilities' });
  const getRecords = serviceOperation(capabilities, 'GetRecords');
  if (!getRecords) throw new Error('No catalogue server (CSW) answers at this address.');
  const version = capabilities.getAttribute('version');
  if (version !== '2.0.2') throw new Error(`The catalogue server answers CSW ${version}, and CSW 2.0.2 is needed.`);
  const schemas = childElements(getRecords, 'Parameter')
    .filter((parameter) => parameter.getAttribute('name')?.toLowerCase() === 'outputschema')
    .flatMap((parameter) => childElements(parameter, 'Value').map(elementText));
  const operators = [...capabilities.getElementsByTagNameNS('*', 'SpatialOperator')].map((operator) => operator.getAttribute('name'));
  const described = {
    name: childText(childElement(capabilities, 'ServiceIdentification'), 'Title') || new URL(address).host,
    address,
    hasIsoRecords: schemas.includes(ISO_19139),
    searchesMapView: operators.includes('BBOX'),
  };
  return { ...described, constraintLanguage: await workingLanguage(described) };
}
