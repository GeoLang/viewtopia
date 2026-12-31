import type { Cells, Chunk, RasterFile, RasterLevel } from './rasterFile';

const MOST_KEPT_BYTES = 512 * 2 ** 20;

interface KeptChunk {
  chunk: Promise<Chunk>;
  bytes: number;
}

// the chunk used last is at the end
const kept = new Map<string, KeptChunk>();
let keptBytes = 0;

const levelIds = new WeakMap<RasterLevel, number>();
let levelCount = 0;

function idOf(level: RasterLevel): number {
  const known = levelIds.get(level);
  if (known !== undefined) return known;
  levelCount += 1;
  levelIds.set(level, levelCount);
  return levelCount;
}

function drop(key: string): void {
  keptBytes -= kept.get(key)?.bytes ?? 0;
  kept.delete(key);
}

export function chunkAt(level: RasterLevel, column: number, row: number): Promise<Chunk> {
  const key = `${idOf(level)} ${column} ${row}`;
  const known = kept.get(key);
  if (known) {
    kept.delete(key);
    kept.set(key, known);
    return known.chunk;
  }
  const bytes = (level.bytes / (level.width * level.height)) * level.chunkWidth * level.chunkHeight;
  const chunk = level.readChunk(column, row);
  chunk.catch(() => drop(key));
  kept.set(key, { chunk, bytes });
  keptBytes += bytes;
  for (const oldest of kept.keys()) {
    if (keptBytes <= MOST_KEPT_BYTES || oldest === key) break;
    drop(oldest);
  }
  return chunk;
}

export function isEmptyCell(value: number, { noData, format }: Pick<RasterFile, 'noData' | 'format'>): boolean {
  if (Number.isNaN(value)) return true;
  // cells of 32 bits have no exact -9999.9
  return noData !== null && value === (format === 'f32' ? Math.fround(noData) : noData);
}

export interface CellWindow {
  left: number;
  top: number;
  width: number;
  height: number;
}

export async function readWindow(file: RasterFile, level: RasterLevel, band: number, window: CellWindow): Promise<Float64Array> {
  const { left, top, width, height } = window;
  const cells = new Float64Array(width * height);
  const { chunkWidth, chunkHeight } = level;
  for (let row = Math.floor(top / chunkHeight); row * chunkHeight < top + height; row++) {
    for (let column = Math.floor(left / chunkWidth); column * chunkWidth < left + width; column++) {
      const { bands, mask } = await chunkAt(level, column, row);
      const values: Cells = bands[band];
      const chunkLeft = column * chunkWidth;
      const rowLength = Math.min(chunkWidth, level.width - chunkLeft);
      const firstRow = Math.max(top, row * chunkHeight);
      const lastRow = Math.min(top + height, (row + 1) * chunkHeight, level.height);
      const firstColumn = Math.max(left, chunkLeft);
      const lastColumn = Math.min(left + width, chunkLeft + rowLength);
      for (let y = firstRow; y < lastRow; y++) {
        const from = (y - row * chunkHeight) * rowLength - chunkLeft;
        const to = (y - top) * width - left;
        for (let x = firstColumn; x < lastColumn; x++) {
          const value = Number(values[from + x]);
          const isEmpty = isEmptyCell(value, file) || (mask !== null && mask[from + x] === 0);
          cells[to + x] = isEmpty ? Number.NaN : value;
        }
      }
    }
  }
  return cells;
}
