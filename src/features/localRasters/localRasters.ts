import type { LayerBounds } from '../../hooks/agentLayerBounds';
import { createWorkerCall } from '../../lib/workerCall';
import { GridsUnavailableError } from '../../overlay/grids';
import { coordinatesFromLonLat, coordinatesToLonLat } from '../../overlay/projicio';
import { randomUuid } from '../../lib/randomUuid';
import type { LonLat } from '../rasterTools/rasterOps';
import { groundUnitOf, type GroundUnit } from './ground';
import { latitudeAt, longitudeAt, MERCATOR_HIGHEST_LATITUDE, mercatorX, mercatorY } from './mercator';
import type { DataFile } from '../gisProject/filePaths';
import type { RasterSource } from '../gisProject/gisProject';
import type { RasterStyle } from '../gisProject/rasterStyle';
import { rasterFiles } from './openRaster';
import type { Placement } from './rasterFile';
import { TILE_SIDE, type TileMesh } from './tilePicture';
import type { CellPlace, OpenAnswer, RasterFacts } from './rasterOperations';

export interface LocalRaster extends RasterFacts {
  id: string;
  name: string;
  source: RasterSource;
  // for an upload later, with the files that lie beside it
  data: DataFile;
  files: DataFile[];
  bounds: LayerBounds;
  highestZoom: number;
  unit: GroundUnit;
}

export interface TileAddress {
  z: number;
  x: number;
  y: number;
}

const call = createWorkerCall(() => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));

// kept after a layer is removed, so that undo can draw it again
const rasters = new Map<string, LocalRaster>();

export function localRaster(id: string): LocalRaster {
  const raster = rasters.get(id);
  if (!raster) throw new Error('The file of this layer is no longer open.');
  return raster;
}

type Convert = (crs: string, flat: Float64Array) => Promise<Float64Array>;

// not a number for a place the coordinate system does not reach
async function convertedPlaces(convert: Convert, crs: string, flat: Float64Array): Promise<Float64Array> {
  try {
    return await convert(crs, flat);
  } catch (failure) {
    if (failure instanceof GridsUnavailableError) throw failure;
    const middle = (flat.length >> 2) * 2;
    await convert(crs, flat.slice(middle, middle + 2));
    // projicio refuses all places when one of them fails
    const places = new Float64Array(flat.length).fill(Number.NaN);
    for (let at = 0; at < flat.length; at += 2) {
      const converted = await convert(crs, flat.slice(at, at + 2)).catch(() => null);
      if (converted) places.set(converted, at);
    }
    return places;
  }
}

export const positionOf = ([a, b, c, d, e, f]: Placement, [column, row]: CellPlace) => [a + b * column + c * row, d + e * column + f * row];

function cellAt([a, b, c, d, e, f]: Placement, x: number, y: number): CellPlace {
  const determinant = b * f - c * e;
  return [((x - a) * f - (y - d) * c) / determinant, ((y - d) * b - (x - a) * e) / determinant];
}

const BOUNDS_STEPS = 32;
// edges of a raster bend between two places
const BOUNDS_MARGIN = 0.005;

async function boundsOf({ placement, crs, width, height }: RasterFacts): Promise<LayerBounds> {
  const flat: number[] = [];
  for (let row = 0; row <= BOUNDS_STEPS; row++) {
    for (let column = 0; column <= BOUNDS_STEPS; column++) {
      flat.push(...positionOf(placement, [(column * width) / BOUNDS_STEPS, (row * height) / BOUNDS_STEPS]));
    }
  }
  const places = await convertedPlaces(coordinatesToLonLat, crs, new Float64Array(flat));
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let at = 0; at < places.length; at += 2) {
    const [longitude, latitude] = [places[at], places[at + 1]];
    if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) continue;
    // files of the whole earth can run from 0 to 360 degrees
    if (longitude > 180.0001) return [-180, -MERCATOR_HIGHEST_LATITUDE, 180, MERCATOR_HIGHEST_LATITUDE];
    west = Math.min(west, longitude);
    south = Math.min(south, latitude);
    east = Math.max(east, longitude);
    north = Math.max(north, latitude);
  }
  if (west > 180 || east < -180 || south > 90 || north < -90) {
    throw new Error(`The raster does not lie on the earth in ${crs.slice(0, 40)}.`);
  }
  const [wide, high] = [(east - west) * BOUNDS_MARGIN, (north - south) * BOUNDS_MARGIN];
  return [
    Math.max(-180, west - wide),
    Math.max(-MERCATOR_HIGHEST_LATITUDE, south - high),
    Math.min(180, east + wide),
    Math.min(MERCATOR_HIGHEST_LATITUDE, north + high),
  ];
}

const HIGHEST_ZOOM = 24;

async function middleCellOf({ placement, crs, width, height }: RasterFacts): Promise<{ highestZoom: number; unit: GroundUnit }> {
  const [column, row] = [width / 2, height / 2];
  const places: CellPlace[] = [[column, row], [column + 1, row], [column, row + 1]];
  const flat = await coordinatesToLonLat(crs, new Float64Array(places.flatMap((place) => positionOf(placement, place))));
  const [x, y] = [0, 2, 4].reduce<[number[], number[]]>(
    ([xs, ys], at) => [[...xs, mercatorX(flat[at])], [...ys, mercatorY(flat[at + 1])]],
    [[], []],
  );
  const cellSide = Math.min(Math.hypot(x[1] - x[0], y[1] - y[0]), Math.hypot(x[2] - x[0], y[2] - y[0]));
  const unit = groundUnitOf([flat[0], flat[1]], [flat[2], flat[3]], Math.hypot(placement[1], placement[4]));
  return { unit, highestZoom: Math.min(HIGHEST_ZOOM, Math.max(0, Math.ceil(Math.log2(1 / (cellSide * TILE_SIDE))))) };
}

export class RasterNotDrawnError extends Error {
  constructor(
    message: string,
    readonly fitsServer: boolean,
  ) {
    super(message);
  }
}

export interface RasterToOpen {
  name: string;
  data: DataFile;
  files: DataFile[];
  crs?: string | null;
  style?: RasterStyle | null;
}

export async function openLocalRaster({ name, data, files, crs = null, style = null }: RasterToOpen): Promise<LocalRaster> {
  const id = randomUuid();
  const answer = await call<OpenAnswer>('open', [id, { files: rasterFiles(data, files), crs, style }]);
  if ('problem' in answer) throw new RasterNotDrawnError(answer.problem, answer.fitsServer);
  const { facts } = answer;
  const [bounds, { highestZoom, unit }] = [await boundsOf(facts), await middleCellOf(facts)];
  const source: RasterSource = { kind: 'raster', path: data.path, crs, style };
  const raster = { ...facts, id, name, source, data, files, bounds, highestZoom, unit };
  rasters.set(id, raster);
  return raster;
}

// columns and rows from the corner of the first cell
export async function cellsAt(raster: LocalRaster, lonLat: Float64Array): Promise<Float64Array> {
  const { placement, crs, unit, width } = raster;
  const places = await convertedPlaces(coordinatesFromLonLat, crs, lonLat);
  const wholeTurn = unit === 'degrees' ? Math.abs(360 / placement[1]) : 0;
  for (let at = 0; at < places.length; at += 2) {
    const [column, row] = cellAt(placement, places[at], places[at + 1]);
    const isATurnAway = wholeTurn > 0 && column < 0 && column + wholeTurn <= width;
    places[at] = isATurnAway ? column + wholeTurn : column;
    places[at + 1] = row;
  }
  return places;
}

const MESH_STEPS = 32;

async function tileMesh(raster: LocalRaster, { z, x, y }: TileAddress): Promise<TileMesh | null> {
  const [west, south, east, north] = raster.bounds;
  const pixels = 2 ** z * TILE_SIDE;
  const [tileLeft, tileTop] = [x * TILE_SIDE, y * TILE_SIDE];
  const onTile = (pixel: number) => Math.min(TILE_SIDE, Math.max(0, pixel));
  const left = onTile(Math.floor(mercatorX(west) * pixels) - tileLeft);
  const right = onTile(Math.ceil(mercatorX(east) * pixels) - tileLeft);
  const top = onTile(Math.floor(mercatorY(north) * pixels) - tileTop);
  const bottom = onTile(Math.ceil(mercatorY(south) * pixels) - tileTop);
  if (left >= right || top >= bottom) return null;

  const side = MESH_STEPS + 1;
  const lonLat = new Float64Array(side * side * 2);
  for (let row = 0; row < side; row++) {
    const latitude = latitudeAt((tileTop + top + ((bottom - top) * row) / MESH_STEPS) / pixels);
    for (let column = 0; column < side; column++) {
      const at = (row * side + column) * 2;
      lonLat[at] = longitudeAt((tileLeft + left + ((right - left) * column) / MESH_STEPS) / pixels);
      lonLat[at + 1] = latitude;
    }
  }
  return { left, top, right, bottom, steps: MESH_STEPS, places: await cellsAt(raster, lonLat) };
}

export async function localTile(id: string, address: TileAddress): Promise<ImageData> {
  const mesh = await tileMesh(localRaster(id), address);
  if (!mesh) return new ImageData(TILE_SIDE, TILE_SIDE);
  return new ImageData(await call<Uint8ClampedArray<ArrayBuffer>>('tile', [id, mesh]), TILE_SIDE, TILE_SIDE);
}

// null for a point outside the raster, and for a band without a value there
export async function localValues(id: string, points: LonLat[]): Promise<((number | null)[] | null)[]> {
  const raster = localRaster(id);
  const places = await cellsAt(raster, new Float64Array(points.flat()));
  return Promise.all(
    points.map((_, index) => {
      const [column, row] = [Math.floor(places[index * 2]), Math.floor(places[index * 2 + 1])];
      const isInside = column >= 0 && column < raster.width && row >= 0 && row < raster.height;
      return isInside ? call<(number | null)[]>('values', [id, [column, row]]) : null;
    }),
  );
}
