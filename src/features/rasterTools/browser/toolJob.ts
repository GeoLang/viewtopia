import type { Bbox } from '../../../lib/bbox';
import { HAS_SERVER } from '../../../lib/deployment';
import { coordinatesToLonLat } from '../../../overlay/projicio';
import type { CellWindow } from '../../localRasters/cellReader';
import { squareMetresOfCell } from '../../localRasters/ground';
import { cellsAt, positionOf, type LocalRaster } from '../../localRasters/localRasters';
import { rasterFiles, type RasterDescription } from '../../localRasters/openRaster';
import type { LonLat, RasterOp } from '../rasterOps';
import type { ValuedShape } from '../layerShapes';
import { bandsOfFormula, MOST_CELLS, MOST_SIDE, type ToolJob, type ToolSettings } from './computeTool';

export const OR_ON_THE_SERVER = HAS_SERVER ? ' Upload the raster to compute it on the server.' : '';

const WEB_MERCATOR = 'EPSG:3857';

export interface BrowserRun {
  op: RasterOp;
  input: LocalRaster;
  settings: Record<string, unknown>;
  // null computes the whole raster
  region: Bbox | null;
  metresPerHeightUnit: number;
  classes: LocalRaster | null;
  name: string;
}

const descriptionOf = ({ data, files, source: { crs } }: LocalRaster): RasterDescription => ({
  files: rasterFiles(data, files),
  crs,
  style: null,
});

const written = (value: number) => value.toLocaleString('en', { maximumSignificantDigits: 7 });

function gridProblem({ placement, crs }: LocalRaster): string | null {
  const [, width, rowTurn, , columnTurn, height] = placement;
  if (rowTurn !== 0 || columnTurn !== 0) return 'The raster is turned against north.';
  if (!(width > 0 && Math.abs(width + height) <= 1e-9 * width)) {
    return `The cells of the raster are ${written(width)} x ${written(-height)}, and the browser computes on square cells only.`;
  }
  if (!/^EPSG:\d+$/.test(crs)) return 'The coordinate system of the raster has no EPSG code, which the result needs.';
  return null;
}

export function browserProblem(op: RasterOp, raster: LocalRaster): string | null {
  const { crs, unit, bandCount } = raster;
  if (op['x-one-band'] && bandCount !== 1) {
    return `The tool reads a raster with one band, and this one has ${bandCount}. Pick one with Band math, such as b0.`;
  }
  if (op['x-metres'] && (unit !== 'metres' || crs === WEB_MERCATOR)) {
    return `The tool measures in metres, and the raster is in ${unit === 'degrees' ? 'degrees' : crs}. The browser needs a system in metres, such as a UTM zone.`;
  }
  return gridProblem(raster);
}

const PART_OF_A_CELL = 1e-6;

function windowBetween([left, right]: [number, number], [top, bottom]: [number, number], { width, height }: LocalRaster): CellWindow {
  const firstColumn = Math.max(0, Math.floor(left + PART_OF_A_CELL));
  const firstRow = Math.max(0, Math.floor(top + PART_OF_A_CELL));
  const window = {
    left: firstColumn,
    top: firstRow,
    width: Math.min(width, Math.ceil(right - PART_OF_A_CELL)) - firstColumn,
    height: Math.min(height, Math.ceil(bottom - PART_OF_A_CELL)) - firstRow,
  };
  if (window.width < 1 || window.height < 1) throw new Error('The current view does not touch the raster.');
  return window;
}

const VIEW_STEPS = 32;

async function windowOfView([west, south, east, north]: Bbox, raster: LocalRaster): Promise<CellWindow> {
  const places: number[] = [];
  for (let row = 0; row <= VIEW_STEPS; row++) {
    for (let column = 0; column <= VIEW_STEPS; column++) {
      places.push(west + ((east - west) * column) / VIEW_STEPS, south + ((north - south) * row) / VIEW_STEPS);
    }
  }
  const cells = await cellsAt(raster, new Float64Array(places));
  const [columns, rows]: [number, number][] = [
    [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY],
    [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY],
  ];
  for (let at = 0; at < cells.length; at++) {
    const range = at % 2 === 0 ? columns : rows;
    if (Number.isNaN(cells[at])) continue;
    range[0] = Math.min(range[0], cells[at]);
    range[1] = Math.max(range[1], cells[at]);
  }
  return windowBetween(columns, rows, raster);
}

function overlap(one: CellWindow, other: CellWindow): CellWindow {
  const [left, top] = [Math.max(one.left, other.left), Math.max(one.top, other.top)];
  return {
    left,
    top,
    width: Math.min(one.left + one.width, other.left + other.width) - left,
    height: Math.min(one.top + one.height, other.top + other.height) - top,
  };
}

function windowAround([column, row]: number[], reach: number, raster: LocalRaster): CellWindow {
  return windowBetween([column - reach, column + reach], [row - reach, row + reach], raster);
}

function bandsRead({ kind }: RasterOp, { expr }: Partial<ToolSettings>, { bandCount }: LocalRaster): number {
  if (kind === 'bandmath') return bandsOfFormula(expr ?? '');
  return ['reclassify', 'focal'].includes(kind) ? bandCount : 1;
}

function sizeProblem({ width, height }: CellWindow, bands: number): string | null {
  if (width * height * bands <= MOST_CELLS) return null;
  const size = `${width.toLocaleString('en')} x ${height.toLocaleString('en')} cells${bands > 1 ? ` in ${bands} bands` : ''}`;
  return `The area has ${size}, and the browser computes up to ${MOST_SIDE} x ${MOST_SIDE} at once. Choose the current view and zoom in.${OR_ON_THE_SERVER}`;
}

const BINARY_DIGITS_OF_A_SUM = 53;

// sums of strips then equal the sum of the whole raster to the last digit
function addedWithoutRounding(areas: Float64Array): Float64Array {
  const largest = areas.reduce((one, other) => Math.max(one, other));
  const step = 2 ** (Math.ceil(Math.log2(largest * MOST_CELLS)) - BINARY_DIGITS_OF_A_SUM);
  return areas.map((area) => Math.round(area / step) * step);
}

async function squareMetresByRow({ placement, crs, unit }: LocalRaster, window: CellWindow): Promise<Float64Array> {
  const cellSize = placement[1];
  if (unit === 'metres' && crs !== WEB_MERCATOR) return addedWithoutRounding(new Float64Array(window.height).fill(cellSize * cellSize));
  const middle = window.left + window.width / 2;
  const sides = Array.from({ length: window.height }, (_, index) => window.top + index + 0.5).flatMap((row) => [
    ...positionOf(placement, [middle - 0.5, row]),
    ...positionOf(placement, [middle + 0.5, row]),
    ...positionOf(placement, [middle, row - 0.5]),
    ...positionOf(placement, [middle, row + 0.5]),
  ]);
  const places = await coordinatesToLonLat(crs, new Float64Array(sides));
  const areas = Float64Array.from({ length: window.height }, (_, row) => {
    const [west, east, north, south] = [0, 2, 4, 6].map((at): LonLat => [places[row * 8 + at], places[row * 8 + at + 1]]);
    return squareMetresOfCell(west, east, north, south);
  });
  return addedWithoutRounding(areas);
}

const LONGEST_SIDE_DEGREES = 0.01;

// sides are straight in longitude and latitude
function withShortSides(ring: GeoJSON.Position[]): number[] {
  const places: number[] = [];
  for (const [index, [x, y]] of ring.entries()) {
    const [nextX, nextY] = ring[index + 1] ?? [x, y];
    const pieces = Math.max(1, Math.ceil(Math.hypot(nextX - x, nextY - y) / LONGEST_SIDE_DEGREES));
    for (let piece = 0; piece < pieces; piece++) {
      places.push(x + ((nextX - x) * piece) / pieces, y + ((nextY - y) * piece) / pieces);
    }
  }
  return places;
}

async function areasInCells(shapes: ValuedShape[], raster: LocalRaster, { left, top }: CellWindow): Promise<Float64Array> {
  const flat: number[] = [];
  for (const { value, geometry } of shapes) {
    if (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon') {
      throw new Error(`The browser writes areas into a raster, and the layer has lines or points.${OR_ON_THE_SERVER}`);
    }
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    for (const rings of polygons) {
      flat.push(value, rings.length);
      for (const ring of rings) {
        const cells = await cellsAt(raster, new Float64Array(withShortSides(ring)));
        flat.push(cells.length / 2, ...cells.map((place, at) => place - (at % 2 === 0 ? left : top)));
      }
    }
  }
  return new Float64Array(flat);
}

function classWindow(window: CellWindow, raster: LocalRaster, classes: LocalRaster): CellWindow {
  const problem = 'Both rasters need the same coordinate system and the same cells for this tool in the browser.';
  const [size, otherSize] = [raster.placement[1], classes.placement[1]];
  const columns = (raster.placement[0] - classes.placement[0]) / size;
  const rows = (classes.placement[3] - raster.placement[3]) / size;
  const isAligned = [columns, rows].every((shift) => Math.abs(shift - Math.round(shift)) < 1e-3);
  if (raster.crs !== classes.crs || Math.abs(size / otherSize - 1) > 1e-9 || !isAligned) throw new Error(problem);
  const inClasses = { ...window, left: window.left + Math.round(columns), top: window.top + Math.round(rows) };
  const isInside =
    inClasses.left >= 0 &&
    inClasses.top >= 0 &&
    inClasses.left + window.width <= classes.width &&
    inClasses.top + window.height <= classes.height;
  if (!isInside) throw new Error(`${classes.name} does not cover the area.`);
  return inClasses;
}

export async function toolJob({ op, input, settings, region, metresPerHeightUnit, classes }: BrowserRun): Promise<ToolJob> {
  const { placement, crs, unit } = input;
  const problem = browserProblem(op, input);
  if (problem) throw new Error(problem);
  const given = settings as Partial<ToolSettings> & {
    observer?: LonLat;
    starting_points?: LonLat[];
    features?: ValuedShape[];
  };
  const cellSize = placement[1];
  const whole = { left: 0, top: 0, width: input.width, height: input.height };
  const area = region ? await windowOfView(region, input) : whole;
  const picked = given.observer ? [given.observer] : (given.starting_points ?? []);
  const places = [...(await cellsAt(input, new Float64Array(picked.flat())))];
  const reach = (given.radius ?? 0) / cellSize;
  const window = given.observer ? overlap(area, windowAround(places, reach, input)) : area;
  const isInside = (place: number, at: number) =>
    at % 2 === 0
      ? place >= window.left && place < window.left + window.width
      : place >= window.top && place < window.top + window.height;
  if (!places.every(isInside)) throw new Error('A picked place is outside the area.');
  const tooLarge = sizeProblem(window, bandsRead(op, given, input));
  if (tooLarge) throw new Error(tooLarge);
  if (op.kind === 'class_statistics') {
    const classProblem = classes ? gridProblem(classes) : 'Pick the raster of classes.';
    if (classProblem) throw new Error(classProblem);
  }

  return {
    kind: op.kind,
    settings: settings as unknown as ToolSettings,
    input: descriptionOf(input),
    chunkHeight: input.chunkHeight,
    window,
    cellSize,
    metresPerHeightUnit: op['x-input'] === 'elevation' ? metresPerHeightUnit : 1,
    epsg: Number(crs.replace('EPSG:', '')),
    isDegrees: unit === 'degrees',
    origin: [placement[0] + window.left * cellSize, placement[3] - window.top * cellSize],
    squareMetres: await squareMetresByRow(input, window),
    points: places.map((place, at) => place - (at % 2 === 0 ? window.left : window.top)),
    areas: await areasInCells(given.features ?? [], input, window),
    classRaster: classes && { input: descriptionOf(classes), window: classWindow(window, input, classes) },
  };
}
