import type { ImportStatus } from '../../lib/importFiles';
import { filteredRows, isDrawable, listService, type ServiceRow } from '../dataSources/serviceListing';
import { arcgisJson } from '../gisProject/arcgisFeatures';
import { asText } from '../gisProject/esriRenderer';
import { portalItemProject } from '../gisProject/portalItem';
import { PAGE_SIZE, PORTAL_ITEM_TYPES, portalAddress, searchPortal, type FoundItem, type PortalItemType } from '../gisProject/portalSearch';
import { useGisProjectStore } from '../gisProject/store';
import { searchCkan } from '../openData/ckan';
import { openCswServer, searchCsw } from '../openData/csw';
import { plainText, type OpenDataFile, type OpenDataPage, type OpenDataset } from '../openData/openData';
import { searchSocrata } from '../openData/socrata';
import type { PortalSource } from './content';

export interface OpenedPortal {
  title: string;
  // the first page is 0
  readPage: (page: number) => Promise<OpenDataPage>;
}

async function addArcgisItem(item: FoundItem): Promise<ImportStatus> {
  await useGisProjectStore.getState().open(await portalItemProject(item), []);
  const { rows } = useGisProjectStore.getState();
  const drawnCount = rows.filter(({ outcome }) => outcome.state === 'onMap').length;
  const reasons = rows.flatMap(({ layer, outcome }) => (outcome.state === 'leftOut' ? [`${layer.name}: ${outcome.reason}`] : []));
  const counted = `${drawnCount} of ${rows.length} layers are on the map.`;
  return { text: [counted, ...reasons].join(' '), failed: drawnCount === 0 };
}

const itemDataset =
  (place: string) =>
  (item: FoundItem): OpenDataset => ({
    id: item.id,
    title: item.title,
    publisher: item.owner,
    place,
    summary: plainText(item.summary),
    pageUrl: `${item.portal}/home/item.html?id=${item.id}`,
    files: [{ label: PORTAL_ITEM_TYPES[item.type], addToMap: () => addArcgisItem(item) }],
  });

async function openArcgisPortal(url: string, query: string): Promise<OpenedPortal> {
  const portal = portalAddress(url);
  // arcgis online answers with the items of every organisation at the address of one
  const organisation = await arcgisJson(`${portal}/sharing/rest/portals/self?f=json`);
  const organisationId = asText(organisation.id);
  const title = asText(organisation.name) ?? new URL(portal).host;
  const words = [query && `(${query})`, organisationId && `orgid:${organisationId}`].filter(Boolean).join(' AND ');
  const types = Object.keys(PORTAL_ITEM_TYPES) as PortalItemType[];
  return {
    title,
    readPage: async (page) => {
      const { items, nextStart } = await searchPortal({ portal, words, types, start: page * PAGE_SIZE + 1 });
      return { datasets: items.map(itemDataset(title)), hasMore: nextStart !== null };
    },
  };
}

function rowFile({ kind, action }: ServiceRow, credit: string): OpenDataFile[] {
  if ('notDrawable' in action) return [];
  if ('opensAddress' in action) {
    const serviceToOpen = { address: action.opensAddress, credit };
    return [{ label: kind, opensList: true, addToMap: async () => ({ serviceToOpen }) }];
  }
  return [{ label: kind, addToMap: async () => ({ text: await action.addToMap(credit || undefined), failed: false }) }];
}

async function openMapService(url: string, query: string, credit: string): Promise<OpenedPortal> {
  const listing = await listService(url);
  const rows = filteredRows(listing.rows.filter(isDrawable), query);
  return {
    title: listing.title,
    readPage: async (page) => {
      const end = (page + 1) * PAGE_SIZE;
      const datasets = rows.slice(page * PAGE_SIZE, end).map((row) => ({
        id: `${row.kind} ${row.group} ${row.name} ${row.title}`,
        title: row.title,
        publisher: null,
        place: row.group ?? row.kind,
        summary: null,
        pageUrl: null,
        files: rowFile(row, credit),
      }));
      return { datasets, hasMore: end < rows.length };
    },
  };
}

// the credit is for the layers of a map service, and datasets of the other portals have their own
export async function openPortal({ type, url, query }: PortalSource, credit: string): Promise<OpenedPortal> {
  const { host } = new URL(url);
  switch (type) {
    case 'ckan': {
      const portal = { name: host, address: url.replace(/\/(dataset\/?)?$/, '') };
      return { title: host, readPage: (page) => searchCkan(portal, query, page) };
    }
    case 'socrata':
      return { title: host, readPage: (page) => searchSocrata(query, page, host) };
    case 'csw': {
      const server = await openCswServer(url);
      return { title: server.name, readPage: (page) => searchCsw(server, query, page, null) };
    }
    case 'arcgis':
      return openArcgisPortal(url, query);
    case 'map_service':
      return openMapService(url, query, credit);
  }
}
