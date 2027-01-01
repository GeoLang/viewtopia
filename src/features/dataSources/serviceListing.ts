import { urlParam, type OGCLayer, type OGCType } from '../../store/ogcLayers';
import { arcgisListing } from './arcgisListing';
import { fetchCapabilities, type Capabilities, type CapabilitiesService } from './capabilities';
import { wfsListing } from './wfsListing';
import { wmsListing } from './wmsListing';
import { wmtsListing } from './wmtsListing';

export type ListedService = Omit<OGCLayer, 'id' | 'type'> & { type: DirectType | 'arcgis' };

export interface AddableRow {
  service: ListedService;
  // the credit of a catalogue record takes the place of the credit of the service
  addToMap: (credit?: string) => Promise<string>;
}

export type ServiceRowAction =
  | AddableRow
  | { opensAddress: string }
  | { notDrawable: string };

export interface ServiceRow {
  title: string;
  name: string;
  group: string | null;
  kind: string;
  action: ServiceRowAction;
}

export interface ServiceListing {
  title: string;
  rows: ServiceRow[];
}

export type DirectType = Exclude<OGCType, 'tileset' | 'branch' | 'local-raster'>;

function statedService(address: string): CapabilitiesService | 'arcgis' | null {
  const stated = urlParam(address, ['service'])?.toLowerCase();
  if (stated === 'wms' || stated === 'wmts' || stated === 'wfs') return stated;
  const path = address.split('?')[0].toLowerCase();
  const named = (['wmts', 'wfs', 'wms'] as const).find((service) => path.includes(service));
  return named ?? (path.includes('/rest/services') ? 'arcgis' : null);
}

/** The type of an address that draws without a list, or null for the address of a whole service. */
export function drawnDirectlyAs(address: string): DirectType | null {
  if (/\.pmtiles(\?|$)/i.test(address)) return 'pmtiles';
  if (/\{TileMatrix\}|\{TileRow\}/i.test(address)) return 'wmts';
  if (address.includes('{')) return 'xyz';
  if (urlParam(address, ['typenames', 'typename'])) return 'wfs';
  if (!urlParam(address, ['layers'])) return null;
  return statedService(address) === 'wfs' ? 'wfs' : 'wms';
}

export function withScheme(address: string): string {
  const trimmed = address.trim();
  return /^([a-z][a-z0-9+.-]*:)?\//i.test(trimmed) || trimmed === '' ? trimmed : `https://${trimmed}`;
}

export function addressFailureText(failure: unknown): string {
  // fetch throws a TypeError without a reason when a server is missing or does not allow other sites
  if (failure instanceof TypeError) {
    return 'No answer. The address is wrong, or the server does not let other websites read it.';
  }
  return failure instanceof Error ? failure.message : String(failure);
}

const LISTINGS: Record<CapabilitiesService, (address: string, root: Element) => ServiceListing> = {
  wms: wmsListing,
  wmts: wmtsListing,
  wfs: wfsListing,
};

// one address can serve several of these, as /geoserver/ows does
async function everyAnswer(address: string): Promise<Capabilities[]> {
  const answers = await Promise.allSettled(
    (['wms', 'wfs', 'wmts'] as const).map((service) => fetchCapabilities(address, service)),
  );
  const found = answers.flatMap((answer) => (answer.status === 'fulfilled' ? [answer.value] : []));
  if (found.length === 0) {
    const reasons = answers.flatMap((answer) => (answer.status === 'rejected' ? [answer.reason] : []));
    throw reasons.find((reason) => reason instanceof TypeError) ?? new Error('No WMS, WFS, WMTS or ArcGIS service answers at this address.');
  }
  // some servers answer every request with the same service
  return found.filter(({ service }, at) => found.findIndex((other) => other.service === service) === at);
}

async function rowsOf(address: string): Promise<ServiceListing> {
  const stated = statedService(address);
  if (stated === 'arcgis') return arcgisListing(address);
  const answers = stated ? [await fetchCapabilities(address, stated)] : await everyAnswer(address);
  const listings = answers.map(({ service, root }) => LISTINGS[service](address, root));
  return { title: listings[0].title, rows: listings.flatMap(({ rows }) => rows) };
}

export const isDrawable = ({ action }: ServiceRow) => !('notDrawable' in action);

export async function listService(address: string): Promise<ServiceListing> {
  const { title, rows } = await rowsOf(address);
  return { title, rows: [...rows.filter(isDrawable), ...rows.filter((row) => !isDrawable(row))] };
}

const comparable = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function hasEveryWord(text: string, words: string): boolean {
  const searched = comparable(text);
  return comparable(words).split(/\s+/).every((word) => searched.includes(word));
}

export function filteredRows(rows: ServiceRow[], words: string): ServiceRow[] {
  return rows.filter(({ title, name, group }) => hasEveryWord(`${title} ${name} ${group ?? ''}`, words));
}
