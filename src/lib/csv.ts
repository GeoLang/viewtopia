// Excel reads a csv without this mark in the local code page and garbles accented names
export const CSV_BYTE_ORDER_MARK = '\uFEFF';

export type DecimalMark = '.' | ',';

export interface NumberGuess {
  example: string;
  columns: number[];
  decimalMark: DecimalMark;
}

export interface CsvTable {
  columns: string[];
  // decimal commas are replaced by points
  rows: string[][];
  misalignedRowCount: number;
  separator: string;
  linesAboveHeader: number;
  hasDecimalCommas: boolean;
  // unset when the file shows whether 1,234 is a thousand or a decimal
  numberGuess: NumberGuess | null;
}

function mostCommon(counts: number[]): { value: number; frequency: number } {
  const frequencies = new Map<number, number>();
  for (const count of counts) frequencies.set(count, (frequencies.get(count) ?? 0) + 1);
  return [...frequencies]
    .map(([value, frequency]) => ({ value, frequency }))
    .reduce((best, other) => (other.frequency > best.frequency ? other : best), { value: 0, frequency: 0 });
}

const SEPARATORS = ['\t', ';', ','];
const SAMPLE_LENGTH = 100_000;
const QUOTED_VALUE = /(^|[\t;,\n])[^\S\t\n]*"(?:[^"]|"")*(?:"|$)/g;

function separatorOf(text: string): string {
  const lines = text
    .slice(0, SAMPLE_LENGTH)
    .replace(QUOTED_VALUE, '$1')
    .split('\n')
    .filter((line) => line.trim() !== '');
  const alikeLineCount = (separator: string) =>
    mostCommon(lines.map((line) => line.split(separator).length).filter((width) => width > 1)).frequency;
  const counts = SEPARATORS.map(alikeLineCount);
  const largest = Math.max(...counts);
  return largest === 0 ? ',' : SEPARATORS[counts.indexOf(largest)];
}

function readRecords(text: string, separator: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let quoted = false;

  const endField = () => {
    record.push(field.trim());
    field = '';
  };
  const endRecord = () => {
    endField();
    const isBlankLine = record.length === 1 && record[0] === '';
    if (!isBlankLine) records.push(record);
    record = [];
  };

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') {
        field += char;
      } else if (text[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        quoted = false;
      }
    } else if (char === '"' && field.trim() === '') {
      field = '';
      quoted = true;
    } else if (char === separator) {
      endField();
    } else if (char === '\n') {
      endRecord();
    } else {
      field += char;
    }
  }
  if (quoted) throw new Error('CSV has a quoted value with no closing quote');
  endRecord();
  return records;
}

// titles and notes above a table fill few of its cells
function headerIndex(records: string[][]): number {
  const filledCounts = records.map((record) => record.filter(Boolean).length);
  const usual = mostCommon(filledCounts).value;
  return Math.max(0, filledCounts.findIndex((count) => count * 2 > usual));
}

export function bareNumber(cell: string): string {
  return cell.replace(/^([-+]?)[$€£]\s*/, '$1').replace(/\s*[%€$£]$/, '');
}

const EITHER_NUMBER = /^[-+]?[1-9]\d{0,2}[.,]\d{3}$/;
const POINT_NUMBER = /^[-+]?(\d*\.\d+|[1-9]\d{0,2}(,\d{3})+(\.\d+)?|[1-9]\d{0,2}(\s\d{3})+\.\d+)$/;
const COMMA_NUMBER = /^[-+]?(\d*,\d+|[1-9]\d{0,2}(\.\d{3})+(,\d+)?|[1-9]\d{0,2}(\s\d{3})+,\d+)$/;
const WHOLE_NUMBER = /^[-+]?(\d+|\d{1,3}(\s\d{3})+)$/;

function decimalMarkOf(number: string, separator: string): DecimalMark | 'either' | null {
  if (separator === ',' && !number.includes(',')) return POINT_NUMBER.test(number) ? '.' : null;
  if (EITHER_NUMBER.test(number)) return 'either';
  if (POINT_NUMBER.test(number)) return '.';
  return COMMA_NUMBER.test(number) ? ',' : null;
}

const withDecimalPoint = (number: string) => number.replace(/[.\s]/g, '').replace(',', '.');

const onlyOne = (marks: Set<DecimalMark>) => (marks.size === 1 ? [...marks][0] : null);

function columnMarks(rows: string[][], index: number, separator: string) {
  const sure = new Set<DecimalMark>();
  let example: string | null = null;
  let numberCount = 0;
  let digitCellCount = 0;
  for (const row of rows) {
    const cell = row[index];
    if (!cell || !/\d/.test(cell)) continue;
    digitCellCount += 1;
    const number = bareNumber(cell);
    const mark = decimalMarkOf(number, separator);
    if (mark !== null || WHOLE_NUMBER.test(number)) numberCount += 1;
    if (mark === 'either') example ??= number;
    else if (mark !== null) sure.add(mark);
  }
  const isNumeric = numberCount >= digitCellCount / 2;
  return { index, isNumeric, sure: onlyOne(sure), example };
}

function withDecimalPoints(columns: string[], rows: string[][], separator: string, chosenMark: DecimalMark | undefined) {
  const numeric = columns.map((_, index) => columnMarks(rows, index, separator)).filter(({ isNumeric }) => isNumeric);
  const markInFile = onlyOne(new Set(numeric.flatMap(({ sure }) => sure ?? [])));
  const decimalMark = markInFile ?? chosenMark ?? (separator === ';' ? ',' : '.');
  const markOf = new Map(numeric.map(({ index, sure }) => [index, sure ?? decimalMark]));

  let hasDecimalCommas = false;
  const readRows = rows.map((row) =>
    row.map((cell, index) => {
      if (!/[.,]/.test(cell) || !markOf.has(index)) return cell;
      const number = bareNumber(cell);
      const mark = decimalMarkOf(number, separator);
      if (mark !== ',' && !(mark === 'either' && markOf.get(index) === ',')) return cell;
      hasDecimalCommas = true;
      return cell.replace(number, withDecimalPoint(number));
    }),
  );

  const guessed = markInFile ? [] : numeric.filter(({ sure, example }) => sure === null && example !== null);
  const numberGuess = guessed.length === 0 ? null : { example: guessed[0].example!, columns: guessed.map(({ index }) => index), decimalMark };
  return { rows: readRows, hasDecimalCommas, numberGuess };
}

export function parseCsv(text: string, chosenMark?: DecimalMark): CsvTable {
  const separator = separatorOf(text);
  const allRecords = readRecords(text, separator);
  const linesAboveHeader = headerIndex(allRecords);
  const [columns, ...records] = allRecords.slice(linesAboveHeader);
  if (records.length === 0) throw new Error('CSV has no data rows');
  // spreadsheets pad rows with blank cells past the last column
  const rows = records.filter((record) =>
    record.slice(columns.length).every((cell) => cell === ''),
  );
  return {
    columns,
    ...withDecimalPoints(columns, rows, separator, chosenMark),
    misalignedRowCount: records.length - rows.length,
    separator,
    linesAboveHeader,
  };
}

export function guessedNumber({ example }: NumberGuess, decimalMark: DecimalMark): string {
  return decimalMark === ',' ? withDecimalPoint(example) : example.replaceAll(',', '');
}

export function csvReadingNote({ linesAboveHeader, numberGuess }: CsvTable): string {
  const lines = linesAboveHeader ? `, ${linesAboveHeader} ${linesAboveHeader === 1 ? 'line' : 'lines'} above the header left out` : '';
  const numbers = numberGuess ? `, numbers like ${numberGuess.example} read as ${guessedNumber(numberGuess, numberGuess.decimalMark)}` : '';
  return lines + numbers;
}

export function csvNumber(cell: string | undefined): number | null {
  // Number('') is 0
  if (!cell) return null;
  const value = Number(cell);
  return Number.isFinite(value) ? value : null;
}

export function skippedRowsNote(skippedRowCount: number): string {
  if (skippedRowCount === 0) return '';
  return `, ${skippedRowCount} ${skippedRowCount === 1 ? 'row' : 'rows'} skipped`;
}

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function csvOf(rows: (string | number)[][]): string {
  return rows.map((row) => `${row.map(csvCell).join(',')}\r\n`).join('');
}
