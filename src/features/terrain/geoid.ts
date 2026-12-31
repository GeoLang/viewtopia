import { fromArrayBuffer } from 'geotiff';
import { bilinear } from './bilinear';
import gridUrl from './egm96-half-degree-centimetres.tif?url';

const DEGREES_PER_CELL = 0.5;
const COLUMNS = 720;
const LAST_ROW = 360;

export type MetersFromEllipsoidToSeaLevel = (longitude: number, latitude: number) => number;

async function readGeoid(): Promise<MetersFromEllipsoidToSeaLevel> {
  const response = await fetch(gridUrl);
  if (!response.ok) throw new Error(`The geoid grid answered HTTP ${response.status}.`);
  const image = await (await fromArrayBuffer(await response.arrayBuffer())).getImage();
  const centimeters = await image.readRasters({ interleave: true });
  const metersAt = (column: number, row: number) =>
    Number(centimeters[Math.min(row, LAST_ROW) * COLUMNS + (column % COLUMNS)]) / 100;
  return (longitude, latitude) =>
    bilinear(
      metersAt,
      (((longitude + 180) % 360) + 360) % 360 / DEGREES_PER_CELL,
      (90 - latitude) / DEGREES_PER_CELL,
    );
}

let geoid: Promise<MetersFromEllipsoidToSeaLevel> | undefined;

export function loadGeoid(): Promise<MetersFromEllipsoidToSeaLevel> {
  geoid ??= readGeoid().catch((failure) => {
    geoid = undefined;
    throw failure;
  });
  return geoid;
}
