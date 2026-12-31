import type { OpenDataPage, OpenDataPortal } from '../openData/openData';
import type { AreaLevel } from './areas';

export interface Category {
  code: string;
  label: string;
}

export interface Dimension {
  id: string;
  label: string;
  categories: Category[];
}

// one code for each dimension, in the order of the dimensions
export type Series = string[];

export interface TableChoices {
  dimensions: Dimension[];
  // the combinations of codes that have values, the ones with the most areas and the newest values first
  series: Series[];
}

export interface StatisticsValue {
  areaCode: string;
  areaName: string;
  period: string;
  value: number;
}

export interface StatisticsTable {
  title: string;
  credit: string;
  levels: AreaLevel[];
  choices: (level: AreaLevel) => Promise<TableChoices>;
  // the chosen code of each dimension by the id of the dimension
  values: (level: AreaLevel, chosenCodes: Record<string, string>) => Promise<StatisticsValue[]>;
}

export interface TableEntry {
  id: string;
  title: string;
}

export interface StatisticsOffice {
  name: string;
  readTables: () => Promise<TableEntry[]>;
  pageUrl: (id: string) => string;
  openTable: (table: TableEntry) => Promise<StatisticsTable>;
}

const PAGE_SIZE = 20;

function tablesWithWords(tables: TableEntry[], words: string): TableEntry[] {
  const wanted = words.toLowerCase().split(/\s+/);
  return tables
    .filter(({ id, title }) => wanted.every((word) => `${title} ${id}`.toLowerCase().includes(word)))
    .sort((left, right) => left.title.length - right.title.length);
}

export function statisticsPortal({ name, readTables, pageUrl, openTable }: StatisticsOffice): OpenDataPortal {
  let tables: Promise<TableEntry[]> | null = null;
  const tablesOnce = () => {
    tables ??= readTables().catch((failure) => {
      tables = null;
      throw failure;
    });
    return tables;
  };
  const search = async (words: string, page: number): Promise<OpenDataPage> => {
    const found = tablesWithWords(await tablesOnce(), words);
    const end = (page + 1) * PAGE_SIZE;
    return {
      datasets: found.slice(page * PAGE_SIZE, end).map((table) => ({
        id: `${name}/${table.id}`,
        title: table.title,
        publisher: table.id,
        place: name,
        summary: null,
        pageUrl: pageUrl(table.id),
        files: [],
        openTable: () => openTable(table),
      })),
      hasMore: end < found.length,
    };
  };
  return { name, search };
}

const LARGEST_SAMPLE = 3;
// countries with values in most tables, their regions have codes with the same start
const SAMPLE_COUNTRIES = ['DE', 'FR', 'IT', 'US', 'ES', 'PL'];

export function sampleAreas(codes: string[]): string[] {
  const usual = SAMPLE_COUNTRIES.flatMap((country) => codes.find((code) => code.startsWith(country)) ?? []);
  return [...new Set([...usual, ...codes])].slice(0, LARGEST_SAMPLE);
}

export interface SampleValue {
  series: Series;
  areaCode: string;
  period: string;
}

export function seriesWithValues(sample: SampleValue[]): Series[] {
  const found = new Map<string, { series: Series; areas: Set<string>; newestYear: string }>();
  for (const { series, areaCode, period } of sample) {
    const key = series.join();
    const entry = found.get(key) ?? { series, areas: new Set(), newestYear: '' };
    entry.areas.add(areaCode);
    const year = period.slice(0, 4);
    if (year > entry.newestYear) entry.newestYear = year;
    found.set(key, entry);
  }
  return [...found.values()]
    .sort((left, right) => right.areas.size - left.areas.size || right.newestYear.localeCompare(left.newestYear))
    .map(({ series }) => series);
}

// tables of the labour force have no total age, these codes are the widest ones
const TOTAL_CODES = ['_T', 'T', 'TOTAL', '_Z', 'Y_GE15', 'Y15-74'];
const RATE_CODE = /^(PC|PT)_?|HAB$|KM2$/;

function preference(code: string, { id }: Dimension): number {
  if (TOTAL_CODES.includes(code) || (id.toUpperCase() === 'FREQ' && code === 'A')) return 2;
  return RATE_CODE.test(code) ? 1 : 0;
}

const bestSeries = (series: Series[], score: (codes: Series) => number) =>
  series.reduce((best, codes) => (score(codes) > score(best) ? codes : best));

export function firstSeries({ dimensions, series }: TableChoices): Series {
  return bestSeries(series, (codes) => codes.reduce((sum, code, at) => sum + preference(code, dimensions[at]), 0));
}

export function seriesWithCode({ series }: TableChoices, current: Series, changed: number, code: string): Series {
  const candidates = series.filter((codes) => codes[changed] === code);
  return bestSeries(candidates, (codes) => codes.filter((other, at) => other === current[at]).length);
}

export const codesByDimension = ({ dimensions }: TableChoices, series: Series): Record<string, string> =>
  Object.fromEntries(dimensions.map(({ id }, at) => [id, series[at]]));

export function seriesLabels({ dimensions }: TableChoices, series: Series): string[] {
  return dimensions.flatMap(({ categories }, at) => {
    const chosen = categories.length > 1 && categories.find(({ code }) => code === series[at]);
    return chosen ? [chosen.label] : [];
  });
}

export interface Period {
  name: string;
  areaCount: number;
}

export function periodsOf(values: StatisticsValue[]): Period[] {
  const counts = new Map<string, number>();
  for (const { period } of values) counts.set(period, (counts.get(period) ?? 0) + 1);
  return [...counts].map(([name, areaCount]) => ({ name, areaCount })).sort((left, right) => right.name.localeCompare(left.name));
}

const MOST_AREAS = 0.8;

// the newest period often has a few areas only
export function newestFullPeriod(periods: Period[]): string {
  const largest = Math.max(...periods.map(({ areaCount }) => areaCount));
  return periods.find(({ areaCount }) => areaCount >= MOST_AREAS * largest)!.name;
}
