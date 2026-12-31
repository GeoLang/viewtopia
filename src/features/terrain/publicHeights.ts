import { requireOnline } from '../../offline/network';
import { bilinear } from './bilinear';
import { loadGeoid } from './geoid';
import { northUpHeights, TILE_CELLS } from './terrariumTile';

export const PUBLIC_TERRAIN_TILES =
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
export const DEEPEST_PUBLIC_ZOOM = 15;

const MOST_TILES_PER_LINE = 40;
const MOST_KEPT_TILES = 128;
const REQUEST_TIMEOUT_MS = 30_000;

interface HeightTile {
  heights: Float32Array;
  isAboveEllipsoid: boolean;
}

export type Position = [longitude: number, latitude: number];

interface Cell {
  column: number;
  row: number;
}

const keptTiles = new Map<string, Promise<HeightTile>>();

async function fetchTile(path: string): Promise<HeightTile> {
  const response = await fetch(PUBLIC_TERRAIN_TILES.replace('{z}/{x}/{y}', path), {
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  }).catch((cause) => {
    throw new Error('The public terrain tiles could not be reached.', { cause });
  });
  if (!response.ok) throw new Error(`The public terrain tiles answered HTTP ${response.status}.`);
  const sources = response.headers.get('x-amz-meta-x-imagery-sources');
  if (sources === null) throw new Error(`Terrain tile ${path} does not name its sources.`);
  return {
    heights: northUpHeights(new Uint8Array(await response.arrayBuffer())),
    // ArcticDEM, pgdc_5m in the tiles, has heights above the ellipsoid, and every other source above sea level
    isAboveEllipsoid: sources.includes('pgdc_5m/'),
  };
}

function loadTile(path: string): Promise<HeightTile> {
  const tile =
    keptTiles.get(path) ??
    fetchTile(path).catch((failure) => {
      keptTiles.delete(path);
      throw failure;
    });
  keptTiles.delete(path);
  keptTiles.set(path, tile);
  if (keptTiles.size > MOST_KEPT_TILES) {
    const [longestUnused] = keptTiles.keys();
    keptTiles.delete(longestUnused);
  }
  return tile;
}

function cellAt([longitude, latitude]: Position, zoom: number): Cell {
  const cells = TILE_CELLS * 2 ** zoom;
  const northing = Math.atanh(Math.sin((latitude * Math.PI) / 180)) / (2 * Math.PI);
  return {
    column: ((longitude + 180) / 360) * cells - 0.5,
    row: (0.5 - northing) * cells - 0.5,
  };
}

function tileOf(column: number, row: number, zoom: number) {
  const tiles = 2 ** zoom;
  const cells = TILE_CELLS * tiles;
  const eastFromDateLine = ((column % cells) + cells) % cells;
  const rowInWorld = Math.min(Math.max(row, 0), cells - 1);
  const x = Math.floor(eastFromDateLine / TILE_CELLS);
  const y = Math.floor(rowInWorld / TILE_CELLS);
  return {
    path: `${zoom}/${x}/${y}`,
    index: (rowInWorld - y * TILE_CELLS) * TILE_CELLS + eastFromDateLine - x * TILE_CELLS,
  };
}

function tilePathsAround(cells: Cell[], zoom: number): string[] {
  const paths = new Set<string>();
  for (const { column, row } of cells) {
    for (const nextColumn of [0, 1]) {
      for (const nextRow of [0, 1]) {
        paths.add(tileOf(Math.floor(column) + nextColumn, Math.floor(row) + nextRow, zoom).path);
      }
    }
  }
  return [...paths];
}

export const MERCATOR_LATITUDE_LIMIT = 85.0511287798066;

export async function heightsAboveSeaLevel(positions: Position[], zoom: number): Promise<number[]> {
  const cells = positions.map((position) => cellAt(position, zoom));
  const tiles = new Map(
    await Promise.all(
      tilePathsAround(cells, zoom).map(async (path) => [path, await loadTile(path)] as const),
    ),
  );
  const needsGeoid = [...tiles.values()].some(({ isAboveEllipsoid }) => isAboveEllipsoid);
  const metersToSeaLevel = needsGeoid ? await loadGeoid() : null;
  return positions.map(([longitude, latitude], index) => {
    const seaLevel = metersToSeaLevel?.(longitude, latitude) ?? 0;
    const heightOf = (column: number, row: number) => {
      const place = tileOf(column, row, zoom);
      const { heights, isAboveEllipsoid } = tiles.get(place.path)!;
      return heights[place.index] - (isAboveEllipsoid ? seaLevel : 0);
    };
    return bilinear(heightOf, cells[index].column, cells[index].row);
  });
}

function deepestZoomFor(line: Position[]): number {
  let zoom = DEEPEST_PUBLIC_ZOOM;
  const tileCount = () => tilePathsAround(line.map((position) => cellAt(position, zoom)), zoom).length;
  while (tileCount() > MOST_TILES_PER_LINE) zoom -= 1;
  return zoom;
}

const FIRST_ZOOM_WITH_ICE = 11;

function isOnIceSheet([longitude, latitude]: Position): boolean {
  const isGreenland = latitude > 59.5 && latitude < 84 && longitude > -73 && longitude < -11;
  return isGreenland || latitude < -60;
}

export async function heightsAlongLine(line: Position[]): Promise<number[]> {
  requireOnline('the terrain');
  if (line.some(([, latitude]) => Math.abs(latitude) > MERCATOR_LATITUDE_LIMIT)) {
    throw new Error('The terrain tiles end at 85° north and south.');
  }
  const zoom = deepestZoomFor(line);
  // joerd: coarser tiles have the rock below the ice of Greenland and Antarctica
  if (zoom < FIRST_ZOOM_WITH_ICE && line.some(isOnIceSheet)) {
    throw new Error('Heights on the ice of Greenland and Antarctica need a shorter line.');
  }
  const heights = await heightsAboveSeaLevel(line, zoom);
  if (heights.some(Number.isNaN)) throw new Error('The terrain has no height for part of that line.');
  return heights;
}
