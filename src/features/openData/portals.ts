import type { ViewBounds } from '../../lib/viewBounds';
import { searchCkan, type CkanPortal } from './ckan';
import { searchCsw, type CswServer } from './csw';
import type { OpenDataPage, OpenDataPortal, OpenDataset } from './openData';
import { searchSocrata } from './socrata';
import { HAS_SERVER } from '../../lib/deployment';
import { EUROSTAT } from '../statistics/eurostat';
import { OECD } from '../statistics/oecd';
import { statisticsPortal } from '../statistics/statistics';

// open.canada.ca answers browsers on https sites only
const CANADA_ADDRESS = !HAS_SERVER || window.location.protocol === 'https:' ? 'https://open.canada.ca/data' : '/open-data/canada';

const CKAN_PORTALS: CkanPortal[] = [
  { name: 'Canada', address: CANADA_ADDRESS, website: 'https://open.canada.ca/data' },
  { name: 'Ontario', address: 'https://data.ontario.ca' },
  // toronto's portal answers no browser on another site
  ...(HAS_SERVER
    ? [
        {
          name: 'Toronto',
          address: '/open-data/toronto',
          website: 'https://open.toronto.ca',
          forwardedHost: 'https://ckan0.cf.opendata.inter.prod-toronto.ca',
        },
      ]
    : []),
  { name: 'Quebec', address: 'https://www.donneesquebec.ca/recherche' },
  { name: 'British Columbia', address: 'https://catalogue.data.gov.bc.ca' },
  { name: 'California', address: 'https://data.ca.gov' },
  { name: 'Boston', address: 'https://data.boston.gov' },
  { name: 'Switzerland', address: 'https://ckan.opendata.swiss' },
  { name: 'Germany', address: 'https://ckan.govdata.de' },
  { name: 'Italy', address: 'https://www.dati.gov.it/opendata' },
];

const geonetwork = (name: string, address: string): CswServer => ({
  name,
  address,
  constraintLanguage: 'CQL_TEXT',
  hasIsoRecords: true,
  searchesMapView: true,
});

const CSW_SERVERS = [
  geonetwork('Switzerland, geocat.ch', 'https://www.geocat.ch/geonetwork/srv/eng/csw'),
  geonetwork('Germany, GDI-DE', 'https://gdk.gdi-de.org/gdi-de/srv/eng/csw'),
  geonetwork('France, Géoplateforme', 'https://data.geopf.fr/csw'),
  geonetwork('Netherlands, Nationaal Georegister', 'https://www.nationaalgeoregister.nl/geonetwork/srv/dut/csw'),
  geonetwork('Wallonia, Metawal', 'https://metawal.wallonie.be/geonetwork/srv/eng/csw'),
  geonetwork('Scotland, SpatialData.gov.scot', 'https://spatialdata.gov.scot/geonetwork/srv/eng/csw'),
  geonetwork('Norway, Geonorge', 'https://www.geonorge.no/geonetwork/srv/nor/csw'),
  geonetwork('Sweden, Geodataportalen', 'https://www.geodata.se/geodataportalen/srv/swe/csw'),
  geonetwork('Finland, Paikkatietohakemisto', 'https://paikkatietohakemisto.fi/geonetwork/srv/eng/csw'),
];

export const cswPortal = (server: CswServer): OpenDataPortal => ({
  name: server.name,
  searchesMapView: server.searchesMapView,
  search: (words, page, bounds) => searchCsw(server, words, page, bounds),
});

export const CATALOGUE_SERVERS: OpenDataPortal[] = CSW_SERVERS.map(cswPortal);

export const STATISTICS_PORTALS: OpenDataPortal[] = [EUROSTAT, OECD].map(statisticsPortal);

export const DATASET_PORTALS: OpenDataPortal[] = [
  { name: 'Cities and states, US and Canada', search: (words, page) => searchSocrata(words, page) },
  ...CKAN_PORTALS.map((portal) => ({
    name: portal.name,
    search: (words: string, page: number) => searchCkan(portal, words, page),
  })),
];

export interface OpenDataResults extends OpenDataPage {
  failures: string[];
}

function inTurns(lists: OpenDataset[][]): OpenDataset[] {
  const longest = Math.max(0, ...lists.map(({ length }) => length));
  return Array.from({ length: longest }, (_, at) => lists.flatMap((list) => list.slice(at, at + 1))).flat();
}

const LONGEST_SEARCH_MILLISECONDS = 8000;

function noAnswerInTime(): Promise<never> {
  return new Promise((_, reject) => {
    setTimeout(() => reject(new Error('The portal took too long')), LONGEST_SEARCH_MILLISECONDS);
  });
}

export async function searchOpenData(
  portals: OpenDataPortal[],
  words: string,
  page: number,
  bounds: ViewBounds | null = null,
): Promise<OpenDataResults> {
  const answers = await Promise.allSettled(
    portals.map(({ search }) => (portals.length === 1 ? search(words, page, bounds) : Promise.race([search(words, page, bounds), noAnswerInTime()]))),
  );
  const pages = answers.flatMap((answer) => (answer.status === 'fulfilled' ? [answer.value] : []));
  return {
    datasets: inTurns(pages.map(({ datasets }) => datasets)),
    hasMore: pages.some(({ hasMore }) => hasMore),
    failures: portals.filter((_, at) => answers[at].status === 'rejected').map(({ name }) => name),
  };
}
