import { portalJson } from '../openData/openData';
import { countryLevels, EUROPE, nutsLevels, type AreaLevel } from './areas';
import { sampleAreas, seriesWithValues, type StatisticsOffice, type StatisticsTable, type StatisticsValue, type TableChoices, type TableEntry } from './statistics';

const ADDRESS = 'https://ec.europa.eu/eurostat/api/dissemination';
const AREA = 'geo';
const TIME = 'time';

interface TableList {
  link: { item: { label: string; extension: { id: string } }[] };
}

// json-stat 2.0
interface DataAnswer {
  id: string[];
  size: number[];
  value: Record<string, number | null>;
  dimension: Record<string, { label: string; category: { index: Record<string, number>; label: Record<string, string> } }>;
}

async function readTables(): Promise<TableEntry[]> {
  const { link } = (await portalJson(`${ADDRESS}/sdmx/2.1/dataflow/ESTAT/all?format=JSON&lang=en&detail=allstubs`)) as TableList;
  // ids with a dollar sign are saved views of a table
  return link.item.map(({ label, extension }) => ({ id: extension.id.toLowerCase(), title: label })).filter(({ id }) => !id.includes('$'));
}

const codesOf = ({ dimension }: DataAnswer, id: string): string[] =>
  Object.entries(dimension[id].category.index)
    .sort(([, left], [, right]) => left - right)
    .map(([code]) => code);

interface Cell {
  codes: string[];
  value: number;
}

function cellsOf(answer: DataAnswer): Cell[] {
  const codes = answer.id.map((id) => codesOf(answer, id));
  return Object.entries(answer.value).flatMap(([position, value]) => {
    if (value === null) return [];
    let rest = Number(position);
    const cell = new Array<string>(codes.length);
    for (let at = codes.length - 1; at >= 0; at--) {
      cell[at] = codes[at][rest % answer.size[at]];
      rest = Math.floor(rest / answer.size[at]);
    }
    return [{ codes: cell, value }];
  });
}

async function tableData(tableId: string, parameters: string[][]): Promise<DataAnswer> {
  return (await portalJson(`${ADDRESS}/statistics/1.0/data/${tableId}?${new URLSearchParams([['lang', 'EN'], ...parameters])}`)) as DataAnswer;
}

const SAMPLE_PERIODS = '3';

async function choices(tableId: string, level: AreaLevel): Promise<TableChoices> {
  const areas = sampleAreas(level.codes).map((code) => [AREA, code]);
  const answer = await tableData(tableId, [...areas, ['lastTimePeriod', SAMPLE_PERIODS]]);
  const kept = answer.id.flatMap((id, at) => (id === AREA || id === TIME ? [] : [at]));
  const areaPosition = answer.id.indexOf(AREA);
  const timePosition = answer.id.indexOf(TIME);
  const series = seriesWithValues(
    cellsOf(answer).map(({ codes }) => ({ series: kept.map((at) => codes[at]), areaCode: codes[areaPosition], period: codes[timePosition] })),
  );
  const dimensions = kept.map((at, position) => {
    const { label, category } = answer.dimension[answer.id[at]];
    const used = new Set(series.map((codes) => codes[position]));
    const categories = codesOf(answer, answer.id[at]).filter((code) => used.has(code));
    return { id: answer.id[at], label, categories: categories.map((code) => ({ code, label: category.label[code] })) };
  });
  return { dimensions, series };
}

async function values(tableId: string, level: AreaLevel, chosenCodes: Record<string, string>): Promise<StatisticsValue[]> {
  const answer = await tableData(tableId, [...Object.entries(chosenCodes), ['geoLevel', level.id]]);
  const areaPosition = answer.id.indexOf(AREA);
  const timePosition = answer.id.indexOf(TIME);
  const levelCodes = new Set(level.codes);
  return cellsOf(answer)
    .map(({ codes, value }) => ({
      areaCode: codes[areaPosition],
      areaName: answer.dimension[AREA].category.label[codes[areaPosition]],
      period: codes[timePosition],
      value,
    }))
    .filter(({ areaCode }) => levelCodes.has(areaCode));
}

// the api gives the codes that a table uses as xml only
async function areaCodes(tableId: string): Promise<string[]> {
  const response = await fetch(`${ADDRESS}/sdmx/2.1/contentconstraint/ESTAT/${tableId.toUpperCase()}`);
  if (!response.ok) throw new Error(`Eurostat answered HTTP ${response.status}`);
  const document = new DOMParser().parseFromString(await response.text(), 'text/xml');
  const areas = [...document.getElementsByTagNameNS('*', 'KeyValue')].find((element) => element.getAttribute('id') === AREA);
  return [...(areas?.getElementsByTagNameNS('*', 'Value') ?? [])].map(({ textContent }) => textContent ?? '');
}

async function openTable({ id, title }: TableEntry): Promise<StatisticsTable> {
  const codes = await areaCodes(id);
  return {
    title,
    credit: `Eurostat (${id})`,
    levels: [...nutsLevels(codes), ...(await countryLevels(codes, 'ISO_A2_EH', EUROPE))],
    choices: (level) => choices(id, level),
    values: (level, chosenCodes) => values(id, level, chosenCodes),
  };
}

export const EUROSTAT: StatisticsOffice = {
  name: 'Eurostat',
  readTables,
  pageUrl: (id) => `https://ec.europa.eu/eurostat/databrowser/view/${id}/default/table?lang=en`,
  openTable,
};
