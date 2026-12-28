// Excel reads a csv without this mark in the local code page and garbles accented names
export const CSV_BYTE_ORDER_MARK = '\uFEFF';

export interface CsvTable {
  columns: string[];
  rows: string[][];
  misalignedRowCount: number;
}

function readRecords(text: string): string[][] {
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
    } else if (char === ',') {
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

export function parseCsv(text: string): CsvTable {
  const [columns, ...records] = readRecords(text);
  if (records.length === 0) throw new Error('CSV has no data rows');
  // spreadsheets pad rows with blank cells past the last column
  const rows = records.filter((record) =>
    record.slice(columns.length).every((cell) => cell === ''),
  );
  return { columns, rows, misalignedRowCount: records.length - rows.length };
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
