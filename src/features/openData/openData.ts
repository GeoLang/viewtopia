import type { ImportStatus } from '../../lib/importFiles';
import type { StatisticsTable } from '../statistics/statistics';

export interface OpenDataFile {
  label: string;
  addToMap: () => Promise<ImportStatus>;
}

export interface OpenDataset {
  id: string;
  title: string;
  publisher: string | null;
  place: string;
  summary: string | null;
  pageUrl: string;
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
  // the first page is 0
  search: (words: string, page: number) => Promise<OpenDataPage>;
}

export async function portalJson(url: string, headers: Record<string, string> = {}): Promise<unknown> {
  const response = await fetch(url, { headers });
  if (!response.ok) throw new Error(`The portal answered HTTP ${response.status}`);
  return response.json();
}

export function plainText(html: string | null): string | null {
  if (html === null) return null;
  const text = new DOMParser().parseFromString(html, 'text/html').body.textContent ?? '';
  return text.replace(/\s+/g, ' ').trim() || null;
}
