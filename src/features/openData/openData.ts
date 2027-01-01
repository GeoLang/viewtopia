import type { ImportStatus } from '../../lib/importFiles';
import type { ViewBounds } from '../../lib/viewBounds';
import { BROWSER_IMPORT_LIMIT_BYTES, formatBytes } from '../tilesets/api';
import type { StatisticsTable } from '../statistics/statistics';

// a service whose layer is chosen from its list, with the credit of the dataset that links it
export interface ServiceToOpen {
  address: string;
  credit: string;
}

export type AddedToMap = ImportStatus | { serviceToOpen: ServiceToOpen };

export interface OpenDataFile {
  label: string;
  addToMap: () => Promise<AddedToMap>;
  // set for a folder or a service, which has a list and no layer
  opensList?: true;
}

export interface OpenDataset {
  id: string;
  title: string;
  publisher: string | null;
  place: string;
  summary: string | null;
  licence?: string | null;
  pageUrl: string | null;
  files: OpenDataFile[];
  // the values are chosen before a table of statistics is added
  openTable?: () => Promise<StatisticsTable>;
}

export interface OpenDataPage {
  datasets: OpenDataset[];
  hasMore: boolean;
}

export interface OpenDataPortal {
  name: string;
  searchesMapView?: boolean;
  // the first page is 0, bounds are null for a portal that does not search the map view
  search: (words: string, page: number, bounds: ViewBounds | null) => Promise<OpenDataPage>;
}

export async function portalJson(url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(`The portal answered HTTP ${response.status}`);
  return response.json();
}

export class FileTooLargeError extends Error {}

export function requireBrowserSize(size: number): void {
  if (size > BROWSER_IMPORT_LIMIT_BYTES) {
    throw new FileTooLargeError(
      `the file has ${formatBytes(size)}, and at most ${formatBytes(BROWSER_IMPORT_LIMIT_BYTES)} are read from a portal.`,
    );
  }
}

// two maps of a portal can draw the same dataset
export const withoutRepeats = (datasets: OpenDataset[]) =>
  datasets.filter(({ id }, at) => datasets.findIndex((other) => other.id === id) === at);

export function plainText(html: string | null): string | null {
  if (html === null) return null;
  const text = new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '';
  return text.replace(/\s+/g, ' ').trim() || null;
}
