import { crc32, deflateSync } from 'node:zlib';

const CELLS = 256;

function chunk(type, content) {
  const typed = Buffer.concat([Buffer.from(type, 'latin1'), content]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(content.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(typed));
  return Buffer.concat([length, typed, checksum]);
}

export function terrariumPng(path, heightAt) {
  const [zoom, x, y] = path.split('/').map(Number);
  const worldCells = CELLS * 2 ** zoom;
  const rows = Buffer.alloc(CELLS * (1 + CELLS * 3));
  for (let row = 0; row < CELLS; row += 1) {
    const northing = Math.PI * (1 - (2 * (y * CELLS + row + 0.5)) / worldCells);
    const latitude = (Math.atan(Math.sinh(northing)) * 180) / Math.PI;
    for (let column = 0; column < CELLS; column += 1) {
      const longitude = ((x * CELLS + column + 0.5) / worldCells) * 360 - 180;
      const encoded = Math.round((heightAt(longitude, latitude) + 32768) * 256);
      rows.writeUIntBE(encoded, row * (1 + CELLS * 3) + 1 + column * 3, 3);
    }
  }
  const header = Buffer.from([0, 0, 1, 0, 0, 0, 1, 0, 8, 2, 0, 0, 0]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 1 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export const terrariumPath = (url) => /terrarium\/(\d+\/\d+\/\d+)\.png/.exec(url)?.[1];
export const TILE_SOURCES_HEADER = 'x-amz-meta-x-imagery-sources';
