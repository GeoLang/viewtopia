import { readWindow, type CellWindow } from '../../localRasters/cellReader';
import { openRaster, type RasterDescription } from '../../localRasters/openRaster';
import type { CellFormat, RasterFile } from '../../localRasters/rasterFile';
import type { ClassStatistics, RasterOpSummary } from '../rasterOps';
import { joinStrips, type BandTotals, type ClassAreas, type RasterStrip } from './joinStrips';
import {
  aspect,
  bandMath,
  contours,
  contributingArea,
  drainageBasins,
  floodDepth,
  flowDirection,
  focalStats,
  hillshade,
  polygonize,
  rasterize,
  reclassify,
  removeDepressions,
  slope,
  viewshed,
  writeGeotiff,
  zonalStats,
} from './terrano-wasm/terrano_wasm';

export const MOST_SIDE = 4096;
export const MOST_CELLS = MOST_SIDE * MOST_SIDE;

export interface ToolSettings {
  unit: 'degrees' | 'percent';
  azimuth: number;
  altitude: number;
  classes: { min: number; max: number; value: number }[];
  expr: string;
  interval: number;
  base: number;
  op: string;
  radius: number;
  shape: string;
  statistic: 'mean' | 'min' | 'max' | 'sum' | 'standard_deviation';
  height: number;
  water_level: number;
  depressions: string;
  partition: string;
  method: string;
}

export interface ToolJob {
  kind: string;
  settings: ToolSettings;
  input: RasterDescription;
  // rows of the input that are decoded together
  chunkHeight: number;
  // that the result covers
  window: CellWindow;
  cellSize: number;
  metresPerHeightUnit: number;
  epsg: number;
  isDegrees: boolean;
  origin: [x: number, y: number];
  // of one cell in each row of the window
  squareMetres: Float64Array;
  // columns and rows in the window, one after the other
  points: number[];
  // areas as terrano's rasterize takes them
  areas: Float64Array;
  classRaster: { input: RasterDescription; window: CellWindow } | null;
}

export interface ToolRaster {
  kind: 'raster';
  // one after the other
  geotiff: Uint8Array<ArrayBuffer>[];
  format: CellFormat;
  summary: RasterOpSummary;
  // null for measurements
  classValues: number[] | null;
}

export type ToolAnswer = ToolRaster | { kind: 'lines' | 'areas'; flat: Float64Array };

// wasm modules stop without a reason when they run out of memory
const MOST_CONTOUR_POINTS = 5e5;
const MOST_OUTLINE_POINTS = 3e5;

interface Grid {
  cells: Float64Array;
  width: number;
  height: number;
}

interface ToolOfBrowser {
  // rows and columns around a cell that its result depends on, null for a tool that needs the whole window
  reach: ((settings: ToolSettings) => number) | null;
  readsEveryBand: boolean;
  isOfClasses: boolean;
  format: (settings: ToolSettings) => CellFormat;
  // the highest number of a whole number format without it
  noData?: number;
  // a row of the window that every result also depends on, with the rows up to it. The tool then returns the rows of the window only
  observerRow?: (job: ToolJob) => number;
  compute: (grid: Grid, job: ToolJob, windowAt: { column: number; row: number }) => Float64Array;
}

const WHOLE_NUMBERS: [CellFormat, low: number, high: number][] = [
  ['u8', 0, 2 ** 8],
  ['i8', -(2 ** 7), 2 ** 7],
  ['u16', 0, 2 ** 16],
  ['i16', -(2 ** 15), 2 ** 15],
  ['u32', 0, 2 ** 32],
  ['i32', -(2 ** 31), 2 ** 31],
];

function formatOfClasses(values: number[]): CellFormat {
  if (!values.every(Number.isInteger)) return 'f64';
  // the highest number of each format stands for no value
  const [lowest, highest] = [Math.min(...values), Math.max(...values)];
  return WHOLE_NUMBERS.find(([, low, high]) => lowest >= low && highest < high - 1)?.[0] ?? 'f64';
}

function noDataOf(format: CellFormat): number {
  const [, , end] = WHOLE_NUMBERS.find(([name]) => name === format) ?? ['f64', 0, Number.NaN];
  return end - 1;
}

const measured = { readsEveryBand: false, isOfClasses: false, reach: null };
const classed = { ...measured, isOfClasses: true };

export const RASTER_TOOLS: Record<string, ToolOfBrowser> = {
  slope: {
    ...measured,
    reach: () => 1,
    format: () => 'f32',
    compute: ({ cells, width, height }, { cellSize, settings }) => slope(cells, width, height, cellSize, settings.unit),
  },
  aspect: {
    ...measured,
    reach: () => 1,
    format: () => 'f32',
    compute: ({ cells, width, height }) => aspect(cells, width, height),
  },
  hillshade: {
    ...measured,
    reach: () => 1,
    format: () => 'u8',
    // as gdaldem writes it, 1 is the darkest shade
    noData: 0,
    compute: ({ cells, width, height }, { cellSize, settings: { azimuth, altitude } }) => {
      // Float64Array.from with a function takes 0.5 s longer than map for 4096 x 4096 cells
      return new Float64Array(hillshade(cells, width, height, cellSize, azimuth, altitude)).map((shade) => shade || Number.NaN);
    },
  },
  reclassify: {
    ...classed,
    reach: () => 0,
    readsEveryBand: true,
    format: ({ classes }) => formatOfClasses(classes.map(({ value }) => value)),
    compute: ({ cells, width, height }, { settings: { classes } }) =>
      reclassify(cells, width, height, classes.flatMap(({ min, max, value }) => [min, max, value])),
  },
  focal: {
    ...measured,
    readsEveryBand: true,
    reach: ({ radius }) => radius,
    format: () => 'f64',
    compute: ({ cells, width, height }, { settings: { radius, shape, op } }) =>
      focalStats(cells, width, height, radius, shape, op),
  },
  rasterize: {
    ...classed,
    format: () => 'f64',
    compute: ({ width, height }, { areas }) => rasterize(areas, width, height),
  },
  viewshed: {
    ...classed,
    reach: () => 1,
    observerRow: ({ points: [, row] }) => Math.floor(row),
    format: () => 'u8',
    compute: ({ cells, width, height }, { cellSize, window, points, settings }, windowAt) => {
      const [column, row] = [windowAt.column + Math.floor(points[0]), windowAt.row + Math.floor(points[1])];
      return viewshed(cells, width, height, cellSize, column, row, settings.height, settings.radius, windowAt.row, window.height);
    },
  },
  flood_depth: {
    ...measured,
    format: () => 'f32',
    compute: ({ cells, width, height }, { points, settings: { water_level: level } }) => {
      const starts = points.map(Math.floor);
      for (let at = 0; at < starts.length; at += 2) {
        const ground = cells[starts[at + 1] * width + starts[at]];
        if (!(ground < level)) {
          const found = Number.isNaN(ground) ? 'the raster has no height there' : `the ground there is at ${ground.toFixed(2)} m`;
          throw new Error(`Point ${at / 2 + 1} is not in the water: ${found}, and the water level is ${level} m.`);
        }
      }
      return floodDepth(cells, width, height, level, starts);
    },
  },
  remove_depressions: {
    ...measured,
    format: () => 'f64',
    compute: ({ cells, width, height }, { cellSize, settings }) =>
      removeDepressions(cells, width, height, cellSize, settings.method),
  },
  flow_direction: {
    ...classed,
    format: () => 'u8',
    compute: ({ cells, width, height }, { cellSize, settings }) =>
      flowDirection(cells, width, height, cellSize, settings.depressions),
  },
  flow_accumulation: {
    ...measured,
    format: () => 'f64',
    compute: ({ cells, width, height }, { cellSize, settings: { depressions, partition } }) =>
      contributingArea(cells, width, height, cellSize, depressions, partition),
  },
  watershed: {
    ...classed,
    format: () => 'u32',
    compute: ({ cells, width, height }, { cellSize, settings }) =>
      drainageBasins(cells, width, height, cellSize, settings.depressions),
  },
};

// tools that do not go band by band
export const OTHER_TOOLS = ['bandmath', 'class_statistics', 'contours', 'polygonize'];

export const canBeComputedInStrips = (kind: string) => kind === 'bandmath' || Boolean(RASTER_TOOLS[kind]?.reach);

export function totalsOfBands(result: Float64Array, { width, height }: { width: number; height: number }): BandTotals[] {
  return Array.from({ length: result.length / (width * height) }, (_, band) => {
    const totals = { lowest: Number.POSITIVE_INFINITY, highest: Number.NEGATIVE_INFINITY, count: 0, rowSums: new Float64Array(height) };
    for (let row = 0; row < height; row++) {
      const first = (band * height + row) * width;
      for (let cell = first; cell < first + width; cell++) {
        const value = result[cell];
        if (!Number.isFinite(value)) continue;
        totals.lowest = Math.min(totals.lowest, value);
        totals.highest = Math.max(totals.highest, value);
        totals.rowSums[row] += value;
        totals.count += 1;
      }
    }
    return totals;
  });
}

const MOST_CLASSES_COUNTED = 65_536;

function areasOfClasses(result: Float64Array, { window, squareMetres }: ToolJob): ClassAreas {
  const areas = new Map<number, number>();
  let notCounted = 0;
  for (let cell = 0; cell < result.length; cell++) {
    const value = result[cell];
    if (Number.isNaN(value)) continue;
    const area = squareMetres[Math.floor(cell / window.width) % window.height];
    const known = areas.get(value);
    if (known === undefined && areas.size === MOST_CLASSES_COUNTED) notCounted += area;
    else areas.set(value, (known ?? 0) + area);
  }
  return { areas, notCounted };
}

interface NumberFormat {
  format: CellFormat;
  noData: number;
}

function geotiffOf(result: Float64Array, { format, noData }: NumberFormat, job: ToolJob): Uint8Array<ArrayBuffer> {
  const { window, epsg, isDegrees, origin, cellSize } = job;
  const bytes = writeGeotiff(result, window.width, window.height, epsg, isDegrees, ...origin, cellSize, format, noData);
  return bytes as Uint8Array<ArrayBuffer>;
}

function widened({ left, top, width, height }: CellWindow, reach: number, whole: { width: number; height: number }): CellWindow {
  const [firstColumn, firstRow] = [Math.max(0, left - reach), Math.max(0, top - reach)];
  return {
    left: firstColumn,
    top: firstRow,
    width: Math.min(whole.width, left + width + reach) - firstColumn,
    height: Math.min(whole.height, top + height + reach) - firstRow,
  };
}

function withRow(window: CellWindow, row: number, whole: { height: number }): CellWindow {
  const top = Math.min(window.top, row);
  // a height between two rows is read from both
  const end = Math.max(window.top + window.height, Math.min(whole.height, row + 2));
  return { ...window, top, height: end - top };
}

async function heights(file: RasterFile, band: number, window: CellWindow, factor: number): Promise<Grid> {
  const cells = await readWindow(file, file.levels[0], band, window);
  if (factor !== 1) for (let cell = 0; cell < cells.length; cell++) cells[cell] *= factor;
  return { cells, width: window.width, height: window.height };
}

async function computeBands(tool: ToolOfBrowser, file: RasterFile, job: ToolJob): Promise<Float64Array> {
  const { window, settings, metresPerHeightUnit } = job;
  const around = widened(window, tool.reach?.(settings) ?? 0, file.levels[0]);
  const read = tool.observerRow ? withRow(around, window.top + tool.observerRow(job), file.levels[0]) : around;
  const windowAt = { column: window.left - read.left, row: window.top - read.top };
  const firstRow = tool.observerRow ? 0 : windowAt.row;
  const bandCount = tool.readsEveryBand ? file.bandCount : 1;
  const cellsOfABand = window.width * window.height;
  const isWindow = read.width * read.height === cellsOfABand;
  const result = bandCount === 1 && isWindow ? null : new Float64Array(bandCount * cellsOfABand);
  for (let band = 0; band < bandCount; band++) {
    const computed = tool.compute(await heights(file, band, read, metresPerHeightUnit), job, windowAt);
    if (!result) return computed;
    for (let row = 0; row < window.height; row++) {
      const from = (row + firstRow) * read.width + windowAt.column;
      result.set(computed.subarray(from, from + window.width), band * cellsOfABand + row * window.width);
    }
  }
  return result as Float64Array;
}

// a line has a point at each side between two cell centres that it crosses
function pointsOfContours({ cells, width }: Grid, interval: number, base: number): number {
  const linesBelow = (cell: number) => Math.floor((cells[cell] - base) / interval);
  const crossed = (cell: number, other: number) => Math.abs(linesBelow(cell) - linesBelow(other)) || 0;
  let points = 0;
  for (let cell = 0; cell < cells.length; cell++) {
    if ((cell + 1) % width > 0) points += crossed(cell, cell + 1);
    if (cell + width < cells.length) points += crossed(cell, cell + width);
  }
  return points;
}

// outlines have a point where the four cells around a corner are not two and two side by side
function pointsOfOutlines({ cells, width }: Grid): number {
  let points = 0;
  for (let cell = width; cell < cells.length; cell++) {
    if (cell % width === 0) continue;
    const isSame = (one: number, other: number) => Object.is(cells[one], cells[other]) || cells[one] === cells[other];
    const [topLeft, topRight, bottomLeft] = [cell - width - 1, cell - width, cell - 1];
    const isStraight =
      (isSame(topLeft, bottomLeft) && isSame(topRight, cell)) || (isSame(topLeft, topRight) && isSame(bottomLeft, cell));
    if (!isStraight) points += 1;
  }
  return points;
}

function contourLines(grid: Grid, { interval, base }: ToolSettings): ToolAnswer {
  if (pointsOfContours(grid, interval, base) > MOST_CONTOUR_POINTS) {
    throw new Error(
      `The lines have more than ${MOST_CONTOUR_POINTS.toLocaleString('en')} points, which is the most. Choose a larger height between two lines, or a smaller area.`,
    );
  }
  return { kind: 'lines', flat: contours(grid.cells, grid.width, grid.height, interval, base) };
}

function outlines(grid: Grid): ToolAnswer {
  const measurement = grid.cells.find((value) => !Number.isNaN(value) && !Number.isInteger(value));
  if (measurement !== undefined) {
    throw new Error(`A raster of classes has whole numbers, and this one has ${measurement}. Make classes with Reclassify first.`);
  }
  if (pointsOfOutlines(grid) > MOST_OUTLINE_POINTS) {
    throw new Error(
      `The outlines have more than ${MOST_OUTLINE_POINTS.toLocaleString('en')} points, which is the most. Choose a smaller area.`,
    );
  }
  return { kind: 'areas', flat: polygonize(grid.cells, grid.width, grid.height) };
}

const MEASUREMENTS: NumberFormat = { format: 'f64', noData: Number.NaN };
const STATISTICS_PER_CLASS = 7;
const MOST_CLASSES_WITH_STATISTICS = 1000;

async function classStatistics(grid: Grid, job: ToolJob): Promise<ToolAnswer> {
  if (!job.classRaster) throw new Error('Pick the raster of classes.');
  const { file } = await openRaster(job.classRaster.input);
  const { cells: classes } = await heights(file, 0, job.classRaster.window, 1);
  const square = job.squareMetres;
  const areas = new Map<number, number>();
  for (let cell = 0; cell < classes.length; cell++) {
    if (Number.isNaN(classes[cell]) || Number.isNaN(grid.cells[cell])) continue;
    areas.set(classes[cell], (areas.get(classes[cell]) ?? 0) + square[Math.floor(cell / grid.width)]);
  }
  if (areas.size > MOST_CLASSES_WITH_STATISTICS) {
    throw new Error(`The raster of classes has more than ${MOST_CLASSES_WITH_STATISTICS} values, which is the most. Make fewer with Reclassify.`);
  }
  const flat = zonalStats(grid.cells, classes, grid.width, grid.height);
  if (flat.length === 0) throw new Error('No cell has a value in both rasters.');
  const rows = Array.from({ length: flat.length / STATISTICS_PER_CLASS }, (_, row): ClassStatistics => {
    const [value, , lowest, highest, mean, sum, deviation] = flat.subarray(row * STATISTICS_PER_CLASS);
    return { value, square_metres: areas.get(value) ?? 0, lowest, highest, mean, sum, standard_deviation: deviation };
  });
  const fractional = rows.find(({ value }) => !Number.isInteger(value));
  if (fractional) throw new Error(`The raster of classes has the value ${fractional.value}, and classes are whole numbers.`);
  const column = { mean: 'mean', min: 'lowest', max: 'highest', sum: 'sum', standard_deviation: 'standard_deviation' } as const;
  const painted = new Map(rows.map((row) => [row.value, row[column[job.settings.statistic]]]));
  const result = classes.map((value, cell) => (Number.isNaN(grid.cells[cell]) ? Number.NaN : (painted.get(value) ?? Number.NaN)));
  const summary: RasterOpSummary = { kind: 'class_statistics', classes: rows };
  return { kind: 'raster', geotiff: [geotiffOf(result, MEASUREMENTS, job)], format: MEASUREMENTS.format, summary, classValues: null };
}

async function computedFormula(file: RasterFile, { window, settings: { expr } }: ToolJob): Promise<Float64Array> {
  const cellsOfABand = window.width * window.height;
  const bandsRead = bandsOfFormula(expr);
  if (bandsRead > file.bandCount) {
    throw new Error(`The formula reads b${bandsRead - 1}, and the last band of the raster is b${file.bandCount - 1}.`);
  }
  const bands = new Float64Array(bandsRead * cellsOfABand);
  for (let band = 0; band < bandsRead; band++) {
    bands.set(await readWindow(file, file.levels[0], band, window), band * cellsOfABand);
  }
  return bandMath(bands, window.width, window.height, expr);
}

// the number of the last band, and one for a formula without a band
export function bandsOfFormula(formula: string): number {
  return Math.max(1, ...[...formula.matchAll(/\bb(\d+)\b/g)].map(([, band]) => Number(band) + 1));
}

async function stripOf(file: RasterFile, job: ToolJob): Promise<RasterStrip> {
  const { kind, window, settings } = job;
  if (kind === 'bandmath') {
    const result = await computedFormula(file, job);
    return { bands: totalsOfBands(result, window), format: MEASUREMENTS.format, geotiff: geotiffOf(result, MEASUREMENTS, job) };
  }
  const tool = RASTER_TOOLS[kind];
  const result = await computeBands(tool, file, job);
  const format = tool.format(settings);
  const totals = tool.isOfClasses ? { classes: areasOfClasses(result, job) } : { bands: totalsOfBands(result, window) };
  return { ...totals, format, geotiff: geotiffOf(result, { format, noData: tool.noData ?? noDataOf(format) }, job) };
}

export async function computeStrip(job: ToolJob): Promise<RasterStrip> {
  const { file } = await openRaster(job.input);
  return stripOf(file, job);
}

export async function computeTool(job: ToolJob): Promise<ToolAnswer> {
  const { kind, window, settings, metresPerHeightUnit } = job;
  const { file } = await openRaster(job.input);
  if (kind === 'contours') return contourLines(await heights(file, 0, window, metresPerHeightUnit), settings);
  if (kind === 'polygonize') return outlines(await heights(file, 0, window, 1));
  if (kind === 'class_statistics') return classStatistics(await heights(file, 0, window, 1), job);
  return joinStrips([await stripOf(file, job)]);
}
