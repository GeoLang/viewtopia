import type { CellFormat } from '../../localRasters/rasterFile';
import type { RasterOpSummary } from '../rasterOps';
import type { ToolRaster } from './computeTool';

export interface BandTotals {
  lowest: number;
  highest: number;
  count: number;
  // f64 sums differ in the last digits when strips are added, and sums of whole rows in order do not
  rowSums: Float64Array;
}

export interface ClassAreas {
  // square metres of each class
  areas: Map<number, number>;
  notCounted: number;
}

export type RasterStrip = { geotiff: Uint8Array<ArrayBuffer>; format: CellFormat } & ({ bands: BandTotals[] } | { classes: ClassAreas });

const IFD_AT = 8;
const ENTRY_BYTES = 12;
const ENTRY_COUNT_AT = 4;
const ENTRY_VALUE_AT = 8;
const TAGS = { height: 257, tileOffsets: 324, tileByteCounts: 325 };

interface StripFile {
  bytes: Uint8Array<ArrayBuffer>;
  view: DataView;
  entryAt: (tag: number) => number;
}

function stripFile(bytes: Uint8Array<ArrayBuffer>): StripFile {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const entries = Array.from({ length: view.getUint16(IFD_AT, true) }, (_, entry) => IFD_AT + 2 + entry * ENTRY_BYTES);
  const places = new Map(entries.map((at) => [view.getUint16(at, true), at]));
  return {
    bytes,
    view,
    entryAt: (tag) => {
      const at = places.get(tag);
      if (at === undefined) throw new Error(`A strip of the result has no TIFF tag ${tag}.`);
      return at;
    },
  };
}

function numbersOf({ view, entryAt }: StripFile, tag: number): number[] {
  const at = entryAt(tag);
  const [count, value] = [view.getUint32(at + ENTRY_COUNT_AT, true), view.getUint32(at + ENTRY_VALUE_AT, true)];
  // tiff stores a single number in the entry, and the place of the list for more
  return count === 1 ? [value] : Array.from({ length: count }, (_, index) => view.getUint32(value + index * 4, true));
}

// of files that terrano's writeGeotiff wrote, whose tiles are at the end in the order of their offsets
function joinedGeotiff(geotiffs: Uint8Array<ArrayBuffer>[]): Uint8Array<ArrayBuffer>[] {
  if (geotiffs.length === 1) return geotiffs;
  const files = geotiffs.map(stripFile);
  const [first] = files;
  const byteCounts = files.flatMap((file) => numbersOf(file, TAGS.tileByteCounts));
  const listsAt = first.view.getUint32(first.entryAt(TAGS.tileOffsets) + ENTRY_VALUE_AT, true);
  const header = new Uint8Array(listsAt + byteCounts.length * 8);
  header.set(first.bytes.subarray(0, listsAt));
  const view = new DataView(header.buffer);
  const setEntry = (tag: number, count: number, value: number) => {
    view.setUint32(first.entryAt(tag) + ENTRY_COUNT_AT, count, true);
    view.setUint32(first.entryAt(tag) + ENTRY_VALUE_AT, value, true);
  };
  setEntry(TAGS.height, 1, files.reduce((rows, file) => rows + numbersOf(file, TAGS.height)[0], 0));
  setEntry(TAGS.tileOffsets, byteCounts.length, listsAt);
  setEntry(TAGS.tileByteCounts, byteCounts.length, listsAt + byteCounts.length * 4);
  let offset = header.length;
  for (const [tile, bytes] of byteCounts.entries()) {
    view.setUint32(listsAt + tile * 4, offset, true);
    view.setUint32(listsAt + (byteCounts.length + tile) * 4, bytes, true);
    offset += bytes;
  }
  return [header, ...files.map((file) => file.bytes.subarray(numbersOf(file, TAGS.tileOffsets)[0]))];
}

export function summaryOfValues(strips: BandTotals[][]): Extract<RasterOpSummary, { kind: 'values' }> {
  const bands = strips[0].map((_, band) => {
    const totals = strips.map((bandsOfStrip) => bandsOfStrip[band]);
    const count = totals.reduce((sum, strip) => sum + strip.count, 0);
    if (count === 0) return null;
    return {
      lowest: Math.min(...totals.map(({ lowest }) => lowest)),
      highest: Math.max(...totals.map(({ highest }) => highest)),
      mean: totals.flatMap(({ rowSums }) => [...rowSums]).reduce((sum, row) => sum + row, 0) / count,
    };
  });
  return { kind: 'values', bands };
}

const MOST_CLASSES_LISTED = 256;

function summaryOfClasses(strips: ClassAreas[]): Pick<ToolRaster, 'summary' | 'classValues'> {
  const areas = new Map<number, number>();
  for (const [value, area] of strips.flatMap((strip) => [...strip.areas])) areas.set(value, (areas.get(value) ?? 0) + area);
  const largestFirst = [...areas].sort(([one, area], [other, otherArea]) => otherArea - area || one - other);
  const listed = largestFirst.slice(0, MOST_CLASSES_LISTED).sort(([one], [other]) => one - other);
  const notListed = largestFirst.slice(MOST_CLASSES_LISTED).reduce((sum, [, area]) => sum + area, 0);
  return {
    summary: {
      kind: 'classes',
      areas: listed.map(([value, area]) => ({ value, square_metres: area })),
      other_square_metres: strips.reduce((sum, { notCounted }) => sum + notCounted, notListed),
    },
    classValues: [...areas.keys()],
  };
}

export function joinStrips(strips: RasterStrip[]): ToolRaster {
  const bands = strips.flatMap((strip) => ('bands' in strip ? [strip.bands] : []));
  const classes = strips.flatMap((strip) => ('classes' in strip ? [strip.classes] : []));
  return {
    kind: 'raster',
    format: strips[0].format,
    geotiff: joinedGeotiff(strips.map(({ geotiff }) => geotiff)),
    ...(classes.length > 0 ? summaryOfClasses(classes) : { summary: summaryOfValues(bands), classValues: null }),
  };
}
