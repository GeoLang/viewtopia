const HEADER_BYTES = 227;
const RECORD_HEADER_BYTES = 54;
const COORDINATE_SYSTEM_BYTES = 16;
const POINT_BYTES = 26;
const SCALE = 0.01;

const PROJECTED_SYSTEM_KEY = 3072;
const GROUND = 2;
const BUILDING = 6;

export const POINTS_PER_SIDE = 80;
// 11.5809, 48.1369 in ETRS89 / UTM zone 32N
export const CORNER = { epsgCode: 25832, x: 692000, y: 5334760, height: 515 };
export const ROOF_HEIGHT = 530;
const METRES_BETWEEN_POINTS = 0.5;

// flat ground with a flat roof over its middle
export function lasFile({ epsgCode = null, pointsPerSide = POINTS_PER_SIDE } = {}) {
  const pointCount = pointsPerSide ** 2;
  const recordBytes = epsgCode === null ? 0 : RECORD_HEADER_BYTES + COORDINATE_SYSTEM_BYTES;
  const pointsAt = HEADER_BYTES + recordBytes;
  const file = Buffer.alloc(pointsAt + pointCount * POINT_BYTES);

  file.write('LASF', 0, 'latin1');
  file.writeUInt8(1, 24);
  file.writeUInt8(2, 25);
  file.writeUInt16LE(HEADER_BYTES, 94);
  file.writeUInt32LE(pointsAt, 96);
  file.writeUInt32LE(epsgCode === null ? 0 : 1, 100);
  file.writeUInt8(2, 104);
  file.writeUInt16LE(POINT_BYTES, 105);
  file.writeUInt32LE(pointCount, 107);
  file.writeUInt32LE(pointCount, 111);
  const origin = [CORNER.x, CORNER.y, 0];
  const width = (pointsPerSide - 1) * METRES_BETWEEN_POINTS;
  const extents = [CORNER.x + width, CORNER.x, CORNER.y + width, CORNER.y, ROOF_HEIGHT, CORNER.height];
  [SCALE, SCALE, SCALE, ...origin, ...extents].forEach((value, index) => {
    file.writeDoubleLE(value, 131 + 8 * index);
  });

  if (epsgCode !== null) {
    file.write('LASF_Projection', HEADER_BYTES + 2, 'latin1');
    file.writeUInt16LE(34735, HEADER_BYTES + 18);
    file.writeUInt16LE(COORDINATE_SYSTEM_BYTES, HEADER_BYTES + 20);
    const keys = [1, 1, 0, 1, PROJECTED_SYSTEM_KEY, 0, 1, epsgCode];
    keys.forEach((key, index) => {
      file.writeUInt16LE(key, HEADER_BYTES + RECORD_HEADER_BYTES + 2 * index);
    });
  }

  for (let index = 0; index < pointCount; index += 1) {
    const [column, row] = [index % pointsPerSide, Math.floor(index / pointsPerSide)];
    const isRoof = [column, row].every((step) => step >= pointsPerSide / 4 && step < (3 * pointsPerSide) / 4);
    const at = pointsAt + index * POINT_BYTES;
    const height = isRoof ? ROOF_HEIGHT : CORNER.height;
    const position = [column * METRES_BETWEEN_POINTS, row * METRES_BETWEEN_POINTS, height];
    position.forEach((value, axis) => {
      file.writeInt32LE(Math.round(value / SCALE), at + 4 * axis);
    });
    file.writeUInt16LE(isRoof ? 900 : 100, at + 12);
    file.writeUInt8(0b001001, at + 14);
    file.writeUInt8(isRoof ? BUILDING : GROUND, at + 15);
    const color = isRoof ? [0xff00, 0x4000, 0x2000] : [0x4000, 0xa000, 0x4000];
    color.forEach((value, channel) => {
      file.writeUInt16LE(value, at + 20 + 2 * channel);
    });
  }
  return file;
}
