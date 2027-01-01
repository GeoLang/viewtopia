import type { LayerLegendEntry } from '../symbology/layerLegend';
import { cellColors, type CellColors, type ValueRange } from './cellColors';
import { chunkAt, isEmptyCell, readWindow } from './cellReader';
import { openRaster, type RasterDescription } from './openRaster';
import { NotDrawnLocallyError, type CellFormat, type Placement, type RasterFile } from './rasterFile';
import { tilePicture, type TileMesh } from './tilePicture';

export interface RasterFacts {
  width: number;
  height: number;
  chunkHeight: number;
  bandCount: number;
  format: CellFormat;
  placement: Placement;
  crs: string;
  legend: LayerLegendEntry[];
  hasLostNumbers: boolean;
}

export type OpenAnswer = { facts: RasterFacts } | { problem: string; fitsServer: boolean };

export type CellPlace = [column: number, row: number];

const rasters = new Map<string, { file: RasterFile; colors: CellColors }>();

function opened(id: string): { file: RasterFile; colors: CellColors } {
  const raster = rasters.get(id);
  if (!raster) throw new Error('The file of this layer is no longer open.');
  return raster;
}

async function rangeOf(file: RasterFile, bands: number[]): Promise<ValueRange> {
  if (file.format === 'u8') return [0, 255];
  const level = file.levels[file.levels.length - 1];
  let [low, high] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
  for (let row = 0; row * level.chunkHeight < level.height; row++) {
    for (let column = 0; column * level.chunkWidth < level.width; column++) {
      const chunk = await chunkAt(level, column, row);
      for (const cells of bands.map((band) => chunk.bands[band])) {
        for (let cell = 0; cell < cells.length; cell++) {
          const value = Number(cells[cell]);
          if (!Number.isFinite(value) || isEmptyCell(value, file) || chunk.mask?.[cell] === 0) continue;
          if (value < low) low = value;
          if (value > high) high = value;
        }
      }
    }
  }
  if (low > high) throw new Error('No cell of the raster has a value.');
  return [low, high];
}

async function open(id: string, description: RasterDescription): Promise<OpenAnswer> {
  try {
    const { file, placement, crs } = await openRaster(description);
    const { bandCount, format, hasLostNumbers, levels } = file;
    const colors = await cellColors(hasLostNumbers ? null : description.style, file, (bands) => rangeOf(file, bands));
    rasters.set(id, { file, colors });
    const [{ width, height, chunkHeight }] = levels;
    const { legend } = colors;
    return { facts: { width, height, chunkHeight, bandCount, format, placement, crs, legend, hasLostNumbers } };
  } catch (failure) {
    if (failure instanceof NotDrawnLocallyError) return { problem: failure.message, fitsServer: true };
    return { problem: failure instanceof Error ? failure.message : String(failure), fitsServer: false };
  }
}

function tile(id: string, mesh: TileMesh): Promise<Uint8ClampedArray<ArrayBuffer>> {
  const { file, colors } = opened(id);
  return tilePicture(file, colors, mesh);
}

async function values(id: string, [column, row]: CellPlace): Promise<(number | null)[]> {
  const { file } = opened(id);
  const cell = { left: column, top: row, width: 1, height: 1 };
  const read = Array.from({ length: file.bandCount }, async (_, band) => {
    const [value] = await readWindow(file, file.levels[0], band, cell);
    return Number.isNaN(value) ? null : value;
  });
  return Promise.all(read);
}

export const rasterOperations: Record<string, (...args: never[]) => Promise<unknown>> = { open, tile, values };
