import type { CellColors } from './cellColors';
import { chunkAt, isEmptyCell } from './cellReader';
import type { Chunk, RasterFile, RasterLevel } from './rasterFile';

export const TILE_SIDE = 256;

// places in the raster at equal distances over a part of a tile
export interface TileMesh {
  // pixels of the tile, the last ones excluded
  left: number;
  top: number;
  right: number;
  bottom: number;
  steps: number;
  // column and row of each of the (steps + 1) x (steps + 1) places, not a number where the raster has none
  places: Float64Array;
}

function cellsPerPixel({ left, top, right, bottom, steps, places }: TileMesh): number {
  const side = steps + 1;
  const sizes: number[] = [];
  for (let row = 0; row < steps; row++) {
    for (let column = 0; column < steps; column++) {
      const at = (row * side + column) * 2;
      const across = Math.hypot(places[at + 2] - places[at], places[at + 3] - places[at + 1]);
      const down = Math.hypot(places[at + side * 2] - places[at], places[at + side * 2 + 1] - places[at + 1]);
      const size = Math.min((across * steps) / (right - left), (down * steps) / (bottom - top));
      if (Number.isFinite(size)) sizes.push(size);
    }
  }
  return sizes.sort((one, other) => one - other)[sizes.length >> 1] ?? 1;
}

const HAIR = 1.01;

function levelFor(file: RasterFile, mesh: TileMesh): RasterLevel {
  const wanted = cellsPerPixel(mesh) * HAIR;
  const [finest] = file.levels;
  return [...file.levels].reverse().find((level) => finest.width / level.width <= wanted) ?? finest;
}

function cellIndexes(file: RasterFile, level: RasterLevel, mesh: TileMesh): Int32Array {
  const { left, top, right, bottom, steps, places } = mesh;
  const [finest] = file.levels;
  const [columnScale, rowScale] = [level.width / finest.width, level.height / finest.height];
  const indexes = new Int32Array(TILE_SIDE * TILE_SIDE).fill(-1);
  const side = steps + 1;
  for (let y = top; y < bottom; y++) {
    const down = ((y + 0.5 - top) * steps) / (bottom - top);
    const meshRow = Math.min(steps - 1, Math.floor(down));
    const downShare = down - meshRow;
    for (let x = left; x < right; x++) {
      const across = ((x + 0.5 - left) * steps) / (right - left);
      const meshColumn = Math.min(steps - 1, Math.floor(across));
      const share = across - meshColumn;
      const at = (meshRow * side + meshColumn) * 2;
      const below = at + side * 2;
      const between = (axis: number) =>
        (places[at + axis] * (1 - share) + places[at + 2 + axis] * share) * (1 - downShare) +
        (places[below + axis] * (1 - share) + places[below + 2 + axis] * share) * downShare;
      const column = Math.floor(between(0) * columnScale);
      const row = Math.floor(between(1) * rowScale);
      if (column >= 0 && column < level.width && row >= 0 && row < level.height) {
        indexes[y * TILE_SIDE + x] = row * level.width + column;
      }
    }
  }
  return indexes;
}

export async function tilePicture(file: RasterFile, colors: CellColors, mesh: TileMesh): Promise<Uint8ClampedArray<ArrayBuffer>> {
  const level = levelFor(file, mesh);
  const indexes = cellIndexes(file, level, mesh);
  const chunkColumns = Math.ceil(level.width / level.chunkWidth);
  const chunkOf = (index: number) => {
    const row = Math.floor(index / level.width);
    const column = index - row * level.width;
    return Math.floor(row / level.chunkHeight) * chunkColumns + Math.floor(column / level.chunkWidth);
  };
  const needed = new Set<number>();
  for (const index of indexes) if (index >= 0) needed.add(chunkOf(index));
  const chunks = new Map<number, Chunk>();
  await Promise.all(
    [...needed].map(async (place) => {
      chunks.set(place, await chunkAt(level, place % chunkColumns, Math.floor(place / chunkColumns)));
    }),
  );

  const picture = new Uint8ClampedArray(TILE_SIDE * TILE_SIDE * 4);
  let chunk: Chunk;
  let cell = 0;
  const valueIn = (band: number) => {
    const value = Number(chunk.bands[band][cell]);
    return isEmptyCell(value, file) ? Number.NaN : value;
  };
  for (let pixel = 0; pixel < indexes.length; pixel++) {
    const index = indexes[pixel];
    if (index < 0) continue;
    const row = Math.floor(index / level.width);
    const column = index - row * level.width;
    const place = chunkOf(index);
    chunk = chunks.get(place) as Chunk;
    const chunkLeft = (place % chunkColumns) * level.chunkWidth;
    const rowLength = Math.min(level.chunkWidth, level.width - chunkLeft);
    cell = (row % level.chunkHeight) * rowLength + column - chunkLeft;
    if (chunk.mask?.[cell] === 0) continue;
    const color = colors.colorOf(valueIn);
    if (color) picture.set(color, pixel * 4);
  }
  return picture;
}
