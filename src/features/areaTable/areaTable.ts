import { bareNumber, csvNumber, type CsvTable } from '../../lib/csv';
import { MOST_AREAS, TOTAL_CODES } from '../statistics/statistics';

export interface TableColumn {
  // the place in a row, names can repeat
  index: number;
  name: string;
  cells: Set<string>;
  isNumeric: boolean;
}

export interface AreaTable {
  name: string;
  columns: TableColumn[];
  rows: string[][];
  misalignedRowCount: number;
}

export function areaCodeOf(cell: string): string {
  return (
    cell
      .normalize('NFD')
      .replace(/\p{M}|\s/gu, '')
      .toUpperCase()
      // data.census.gov writes county 01001 as 0500000US01001
      .replace(/^\d{7}US(?=\d)/, '')
      // pandas writes a column of whole numbers with a gap as 1001.0
      .replace(/^(\d+)\.0+$/, '$1')
      // spreadsheets turn 01001 into 1001
      .replace(/^0+(?=\d)/, '')
  );
}

const GROUPED_NUMBER = /^[-+]?\d{1,3}([,\s]\d{3})+(\.\d+)?$/;

export function cellNumber(cell: string | undefined): number | null {
  const digits = cell && bareNumber(cell);
  return csvNumber(digits && GROUPED_NUMBER.test(digits) ? digits.replace(/[,\s]/g, '') : digits);
}

function areMostlyNumbers(cells: Set<string>): boolean {
  let numberCount = 0;
  for (const cell of cells) if (cellNumber(cell) !== null) numberCount += 1;
  return numberCount > 0 && numberCount >= cells.size / 2;
}

type NamedRows = Pick<CsvTable, 'columns' | 'rows'>;

function columnOfNumbers({ columns, rows }: NamedRows, name: RegExp, number: RegExp): number {
  return columns.findIndex((column, index) => {
    const cells = rows.map((row) => row[index]).filter(Boolean);
    return name.test(column) && cells.length > 0 && cells.every((cell) => number.test(cell));
  });
}

// census tables often have a county as state 1 and county 3, which is 01003
function withCountyCodes(table: NamedRows): NamedRows {
  const state = columnOfNumbers(table, /state/i, /^\d{1,2}$/);
  const county = columnOfNumbers(table, /county|cnty/i, /^\d{1,3}$/);
  if (state === -1 || county === -1) return table;
  const { columns, rows } = table;
  const place = Math.max(state, county) + 1;
  const withCell = (cells: string[], cell: string) => [...cells.slice(0, place), cell, ...cells.slice(place)];
  return {
    columns: withCell(columns, `${columns[state]} and ${columns[county]}`),
    rows: rows.map((row) => {
      const cells = columns.map((_, index) => row[index] ?? '');
      const isComplete = cells[state] !== '' && cells[county] !== '';
      return withCell(cells, isComplete ? cells[state].padStart(2, '0') + cells[county].padStart(3, '0') : '');
    }),
  };
}

export const tableName = (fileName: string) => fileName.replace(/\.csv$/i, '');

export function areaTable(fileName: string, table: CsvTable): AreaTable {
  const { columns, rows } = withCountyCodes(table);
  return {
    name: tableName(fileName),
    columns: columns.map((name, index) => {
      const cells = new Set(rows.map((row) => row[index]).filter(Boolean));
      return { index, name: name || `Column ${index + 1}`, cells, isNumeric: areMostlyNumbers(cells) };
    }),
    rows,
    misalignedRowCount: table.misalignedRowCount,
  };
}

const PERIOD_NAME = /^(year|date|period|time|time[ _]period|month|quarter|jahr|datum|année|año|anno)$/i;
const YEAR = /^(18|19|20)\d\d$/;

const isYears = ({ cells }: TableColumn) => cells.size > 1 && [...cells].every((cell) => YEAR.test(cell));

export const isPeriodColumn = (column: TableColumn) => PERIOD_NAME.test(column.name) || isYears(column);

export function periodColumnOf({ columns }: AreaTable, codeColumn: number): TableColumn | null {
  const others = columns.filter(({ index }) => index !== codeColumn);
  return others.find(({ name }) => PERIOD_NAME.test(name)) ?? others.find(isYears) ?? null;
}

// exports of data frames start with a column of row numbers that has no name
export const isRowNumberColumn = ({ index, name }: TableColumn) => index === 0 && name === 'Column 1';

export function valueColumnOf(table: AreaTable, taken: (number | null)[], codeColumn: number): TableColumn | null {
  const usable = table.columns.filter((column) => column.isNumeric && !taken.includes(column.index) && !isRowNumberColumn(column));
  const first = usable.find(({ index }) => index > codeColumn) ?? usable[0] ?? null;
  if (!first || !YEAR.test(first.name)) return first;
  const years = usable.filter(({ name }) => YEAR.test(name)).sort((one, other) => Number(other.name) - Number(one.name));
  const largest = Math.max(...years.map(({ cells }) => cells.size));
  return years.find(({ cells }) => cells.size >= MOST_AREAS * largest)!;
}

export interface AreaRow {
  areaCode: string;
  period: string;
  value: number | null;
  cells: string[];
}

export interface TableRowsChoice {
  codeColumn: number;
  valueColumn: number;
  periodColumn: number | null;
}

export function areaRows({ rows }: AreaTable, { codeColumn, valueColumn, periodColumn }: TableRowsChoice): AreaRow[] {
  return rows.map((cells) => ({
    areaCode: areaCodeOf(cells[codeColumn] ?? ''),
    period: periodColumn === null ? '' : (cells[periodColumn] ?? ''),
    value: cellNumber(cells[valueColumn]),
    cells,
  }));
}

export interface GroupChoice {
  column: TableColumn;
  groups: string[];
  chosen: string;
}

const isTotal = (cell: string) => TOTAL_CODES.includes(cell.toUpperCase());
const cellAt = ({ cells }: AreaRow, index: number) => cells[index] ?? '';

function areaCounts(rows: AreaRow[], index: number): Map<string, number> {
  const areas = new Map<string, Set<string>>();
  for (const row of rows) areas.set(cellAt(row, index), (areas.get(cellAt(row, index)) ?? new Set()).add(row.areaCode));
  return new Map([...areas].map(([cell, codes]) => [cell, codes.size]));
}

export function repeatedAreas(rows: AreaRow[]): number {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const { areaCode } of rows) (seen.has(areaCode) ? repeated : seen).add(areaCode);
  return repeated.size;
}

const LEAST_AREAS = 0.5;

// a table with a row for each sex and age needs one of each before an area has one value
export function chooseGroups(
  { columns }: AreaTable,
  { codeColumn, valueColumn, periodColumn }: TableRowsChoice,
  rows: AreaRow[],
  wanted: Record<number, string>,
): { groupChoices: GroupChoice[]; rows: AreaRow[] } {
  const groupChoices: GroupChoice[] = [];
  let left = rows;
  while (repeatedAreas(left) > 0) {
    const areaCount = new Set(left.map(({ areaCode }) => areaCode)).size;
    const candidates = columns
      .filter(({ index }) => index !== codeColumn && index !== valueColumn && index !== periodColumn)
      .map((column) => {
        const counts = areaCounts(left, column.index);
        return { column, counts, largest: Math.max(...counts.values()) };
      })
      .filter(({ counts, largest }) => counts.size > 1 && largest >= LEAST_AREAS * areaCount)
      .sort((one, other) => other.largest - one.largest || one.counts.size - other.counts.size);
    if (candidates.length === 0) break;
    const [{ column, counts, largest }] = candidates;
    const groups = [...counts.keys()].sort();
    const fullest = groups.filter((group) => counts.get(group) === largest);
    const wantedGroup = wanted[column.index];
    const chosen = counts.has(wantedGroup) ? wantedGroup : (fullest.find(isTotal) ?? fullest[0]);
    groupChoices.push({ column, groups, chosen });
    left = left.filter((row) => cellAt(row, column.index) === chosen);
  }
  return { groupChoices, rows: left };
}

// the column that says in words which area a row is about
export function nameColumnOf({ columns }: AreaTable, codeColumn: number, rows: AreaRow[]): TableColumn | null {
  const isName = ({ index, isNumeric }: TableColumn) =>
    index !== codeColumn && !isNumeric && new Set(rows.map((row) => cellAt(row, index))).size > rows.length / 2;
  return columns.find(isName) ?? null;
}
