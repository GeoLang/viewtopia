import { searchCkan, type CkanPortal } from './ckan';
import type { OpenDataPage, OpenDataPortal, OpenDataset } from './openData';
import { searchSocrata } from './socrata';
import { EUROSTAT } from '../statistics/eurostat';
import { OECD } from '../statistics/oecd';
import { statisticsPortal } from '../statistics/statistics';

// open.canada.ca answers browsers on https sites only
const CANADA_ADDRESS = window.location.protocol === 'https:' ? 'https://open.canada.ca/data' : '/open-data/canada';

const CKAN_PORTALS: CkanPortal[] = [
  { name: 'Canada', address: CANADA_ADDRESS, website: 'https://open.canada.ca/data' },
  { name: 'Ontario', address: 'https://data.ontario.ca' },
  // toronto's portal answers no browser on another site
  {
    name: 'Toronto',
    address: '/open-data/toronto',
    website: 'https://open.toronto.ca',
    forwardedHost: 'https://ckan0.cf.opendata.inter.prod-toronto.ca',
  },
  { name: 'Quebec', address: 'https://www.donneesquebec.ca/recherche' },
  { name: 'British Columbia', address: 'https://catalogue.data.gov.bc.ca' },
  { name: 'California', address: 'https://data.ca.gov' },
  { name: 'Boston', address: 'https://data.boston.gov' },
  { name: 'Switzerland', address: 'https://ckan.opendata.swiss' },
  { name: 'Germany', address: 'https://ckan.govdata.de' },
  { name: 'Italy', address: 'https://www.dati.gov.it/opendata' },
];

export const STATISTICS_PORTALS: OpenDataPortal[] = [EUROSTAT, OECD].map(statisticsPortal);

export const DATASET_PORTALS: OpenDataPortal[] = [
  { name: 'Cities and states, US and Canada', search: searchSocrata },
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

export async function searchOpenData(portals: OpenDataPortal[], words: string, page: number): Promise<OpenDataResults> {
  const answers = await Promise.allSettled(
    portals.map(({ search }) => (portals.length === 1 ? search(words, page) : Promise.race([search(words, page), noAnswerInTime()]))),
  );
  const pages = answers.flatMap((answer) => (answer.status === 'fulfilled' ? [answer.value] : []));
  return {
    datasets: inTurns(pages.map(({ datasets }) => datasets)),
    hasMore: pages.some(({ hasMore }) => hasMore),
    failures: portals.filter((_, at) => answers[at].status === 'rejected').map(({ name }) => name),
  };
}
