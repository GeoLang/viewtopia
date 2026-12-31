import { unzlibSync } from 'fflate';

export const TILE_CELLS = 256;

const SIGNATURE_BYTES = 8;
const BYTES_PER_CELL = 3;
const ROW_BYTES = TILE_CELLS * BYTES_PER_CELL;
// png: 256 x 256, 8 bits, colour type 2 which is rgb, deflate, adaptive filters, not interlaced
const RGB_TILE_HEADER = [0, 0, 1, 0, 0, 0, 1, 0, 8, 2, 0, 0, 0].join();

function compressedRows(png: Uint8Array): Uint8Array {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const parts: Uint8Array[] = [];
  for (let start = SIGNATURE_BYTES; start < png.length; ) {
    const length = view.getUint32(start);
    const type = String.fromCharCode(...png.subarray(start + 4, start + 8));
    const content = png.subarray(start + 8, start + 8 + length);
    if (type === 'IHDR' && content.join() !== RGB_TILE_HEADER) {
      throw new Error('A terrain tile is not a 256 x 256 RGB image.');
    }
    if (type === 'IDAT') parts.push(content);
    start += length + 12;
  }
  const joined = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let written = 0;
  for (const part of parts) {
    joined.set(part, written);
    written += part.length;
  }
  return joined;
}

function paeth(left: number, above: number, aboveLeft: number): number {
  const toLeft = Math.abs(above - aboveLeft);
  const toAbove = Math.abs(left - aboveLeft);
  const toAboveLeft = Math.abs(left + above - 2 * aboveLeft);
  if (toLeft <= toAbove && toLeft <= toAboveLeft) return left;
  return toAbove <= toAboveLeft ? above : aboveLeft;
}

const FILTERS: ((left: number, above: number, aboveLeft: number) => number)[] = [
  () => 0,
  (left) => left,
  (_, above) => above,
  (left, above) => (left + above) >> 1,
  paeth,
];

// browsers that hide the fingerprint of a canvas change its pixels, and one step of red is 256 m
function pixelBytes(png: Uint8Array): Uint8Array {
  const rows = unzlibSync(compressedRows(png));
  const pixels = new Uint8Array(TILE_CELLS * ROW_BYTES);
  for (let row = 0; row < TILE_CELLS; row += 1) {
    const source = row * (ROW_BYTES + 1);
    const target = row * ROW_BYTES;
    const predicted = FILTERS[rows[source]];
    for (let byte = 0; byte < ROW_BYTES; byte += 1) {
      const hasLeft = byte >= BYTES_PER_CELL;
      const left = hasLeft ? pixels[target + byte - BYTES_PER_CELL] : 0;
      const above = row > 0 ? pixels[target + byte - ROW_BYTES] : 0;
      const aboveLeft = hasLeft && row > 0 ? pixels[target + byte - ROW_BYTES - BYTES_PER_CELL] : 0;
      pixels[target + byte] = rows[source + 1 + byte] + predicted(left, above, aboveLeft);
    }
  }
  return pixels;
}

// the deepest sea is 10,935 m, and lower values are the edge of a file without data
const LOWEST_HEIGHT_METERS = -11_000;

export function northUpHeights(png: Uint8Array): Float32Array {
  const pixels = pixelBytes(png);
  const heights = new Float32Array(TILE_CELLS * TILE_CELLS);
  for (let cell = 0; cell < heights.length; cell += 1) {
    const red = cell * BYTES_PER_CELL;
    const meters = pixels[red] * 256 + pixels[red + 1] + pixels[red + 2] / 256 - 32768;
    heights[cell] = meters < LOWEST_HEIGHT_METERS ? Number.NaN : meters;
  }
  return heights;
}
