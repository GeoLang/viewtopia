import { withoutLeadingSuite } from './addressSearchTexts';
import { csvNumber, csvOf, csvReadingNote, parseCsv } from './csv';
import { LATITUDE_COLUMNS, LONGITUDE_COLUMNS } from './trackParsers';
import { geocodeAddresses } from '../services/geocode';

const ADDRESS_COLUMNS = ['address', 'street address', 'street_address', 'full address', 'full_address'];
const LOCALITY_COLUMNS = ['city', 'municipality', 'town'];
const REGION_COLUMNS = ['province', 'state'];

export function hasPlaceColumns(columns: string[]): boolean {
  const header = columns.map((column) => column.toLowerCase());
  const hasOneOf = (names: string[]) => names.some((name) => header.includes(name));
  return hasOneOf(ADDRESS_COLUMNS) || (hasOneOf(LONGITUDE_COLUMNS) && hasOneOf(LATITUDE_COLUMNS));
}

export interface PlacedCsv {
  text: string;
  placedAddresses: string[];
  unplacedAddresses: string[];
  lookupFailure: string | null;
  droppedRowCount: number;
  readingNote: string;
}

/** Fills in the coordinates of the rows that have an address and no position. */
export async function placeCsvRows(text: string): Promise<PlacedCsv> {
  const table = parseCsv(text);
  const { columns, rows, misalignedRowCount } = table;
  const readingNote = csvReadingNote(table);
  const header = columns.map((column) => column.toLowerCase());
  const columnIn = (names: string[]) => header.findIndex((column) => names.includes(column));
  const longitudeIndex = columnIn(LONGITUDE_COLUMNS);
  const latitudeIndex = columnIn(LATITUDE_COLUMNS);
  const addressIndex = columnIn(ADDRESS_COLUMNS);
  const areaIndexes = [columnIn(LOCALITY_COLUMNS), columnIn(REGION_COLUMNS)];

  const rowsToPlace = rows.filter(
    (row) =>
      row[addressIndex] &&
      (csvNumber(row[longitudeIndex]) === null || csvNumber(row[latitudeIndex]) === null),
  );
  if (rowsToPlace.length === 0) {
    return {
      text: csvOf([columns, ...rows]),
      placedAddresses: [],
      unplacedAddresses: [],
      lookupFailure: null,
      droppedRowCount: misalignedRowCount,
      readingNote,
    };
  }

  const queries = rowsToPlace.map((row) =>
    [withoutLeadingSuite(row[addressIndex]), ...areaIndexes.map((index) => row[index])]
      .filter(Boolean)
      .join(', '),
  );
  let lookupFailure: string | null = null;
  const positions = await geocodeAddresses(queries).catch((failure: Error) => {
    lookupFailure = failure.message;
    return queries.map(() => null);
  });
  const positionOf = new Map(rowsToPlace.map((row, index) => [row, positions[index]]));
  if (rowsToPlace.length === rows.length && positions.every((position) => position === null)) {
    throw new Error(lookupFailure ?? 'none of the addresses was found');
  }
  const hasPositionColumns = longitudeIndex >= 0 && latitudeIndex >= 0;

  const placedRows = rows.map((row) => {
    const position = positionOf.get(row);
    // spreadsheets leave trailing blank cells out
    const cells = columns.map((_, index) => row[index] ?? '');
    if (!hasPositionColumns) return [...cells, position?.lat ?? '', position?.lng ?? ''];
    if (!position) return cells;
    return cells.map((cell, index) => {
      if (index === latitudeIndex) return position.lat;
      return index === longitudeIndex ? position.lng : cell;
    });
  });
  const addressesWhere = (isPlaced: boolean) =>
    rowsToPlace
      .filter((row) => (positionOf.get(row) !== null) === isPlaced)
      .map((row) => row[addressIndex]);
  return {
    text: csvOf([hasPositionColumns ? columns : [...columns, 'latitude', 'longitude'], ...placedRows]),
    placedAddresses: addressesWhere(true),
    unplacedAddresses: addressesWhere(false),
    lookupFailure,
    droppedRowCount: misalignedRowCount,
    readingNote,
  };
}

export function placedRowsNote({ placedAddresses, unplacedAddresses, lookupFailure }: PlacedCsv): string {
  if (lookupFailure) return `, addresses not looked up: ${lookupFailure}`;
  const placed = placedAddresses.length ? `, placed by address: ${placedAddresses.join('; ')}` : '';
  const unplaced = unplacedAddresses.length ? `, address not found: ${unplacedAddresses.join('; ')}` : '';
  return placed + unplaced;
}
