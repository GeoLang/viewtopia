import { coordinatesToLonLat } from '../../../overlay/projicio';
import { hsvToRgb } from '../../gisProject/esriRenderer';
import type { RasterStyle } from '../../gisProject/rasterStyle';
import { metresBetween } from '../../localRasters/ground';
import { positionOf, type LocalRaster } from '../../localRasters/localRasters';
import type { LonLat, RasterOpSummary } from '../rasterOps';
import type { ToolJob, ToolRaster } from './computeTool';

// blue, cyan, green, yellow and red, as tiletopia draws measurements
const MEASUREMENT_COLORS = ['000080ff', '0099ffff', '00cc4dff', 'ffff00ff', 'ff3300ff'];
// the golden angle, so that classes with numbers in a row differ most
const HUE_STEP = 137.5;

const CLASS_NAMES: Record<string, Record<number, string>> = {
  viewshed: { 0: 'hidden', 1: 'visible' },
  flow_direction: {
    0: 'out of the area',
    1: 'east',
    2: 'south-east',
    4: 'south',
    8: 'south-west',
    16: 'west',
    32: 'north-west',
    64: 'north',
    128: 'north-east',
  },
};

const isTransparent = (kind: string, value: number) => kind === 'viewshed' && value === 0;

function classColor(value: number): string {
  const hue = (((value * HUE_STEP) % 360) + 360) % 360;
  return hsvToRgb(hue, 75, 95).map((channel) => Math.floor(channel).toString(16).padStart(2, '0')).join('');
}

export function styleOfResult(kind: string, { format, classValues }: ToolRaster): RasterStyle | null {
  if (classValues) {
    const drawn = classValues.filter((value) => !isTransparent(kind, value));
    if (drawn.length === 0) return null;
    return { kind: 'values', band: 1, matching: 'exact', colors: drawn.map((value) => [value, `${classColor(value)}ff`]), clear: [] };
  }
  return format === 'u8' ? null : { kind: 'stretch', band: 1, colors: MEASUREMENT_COLORS, clear: [] };
}

export function namedClasses(kind: string, summary: RasterOpSummary): RasterOpSummary {
  if (summary.kind !== 'classes') return summary;
  const areas = summary.areas.map((area) => {
    const name = CLASS_NAMES[kind]?.[area.value];
    return {
      ...area,
      ...(name ? { name } : {}),
      ...(isTransparent(kind, area.value) ? {} : { color: `#${classColor(area.value)}` }),
    };
  });
  return { ...summary, areas };
}

interface FlatReader {
  isAtEnd: () => boolean;
  next: () => number;
  places: (count: number) => [column: number, row: number][];
}

function readerOf(flat: Float64Array): FlatReader {
  let at = 0;
  const next = () => flat[at++];
  return {
    isAtEnd: () => at >= flat.length,
    next,
    places: (count) => Array.from({ length: count }, () => [next(), next()]),
  };
}

async function lonLatOf(lines: [number, number][][], { placement, crs }: LocalRaster, { window }: ToolJob): Promise<LonLat[][]> {
  const flat = new Float64Array(lines.reduce((sum, line) => sum + line.length, 0) * 2);
  let at = 0;
  for (const [column, row] of lines.flat()) {
    flat.set(positionOf(placement, [column + window.left, row + window.top]), at);
    at += 2;
  }
  // projicio builds its transform again in every call
  const places = await coordinatesToLonLat(crs, flat);
  let next = 0;
  return lines.map((line) => line.map((): LonLat => [places[next++], places[next++]]));
}

function grouped<Shape>(shapes: { value: number; shape: Shape }[]): [value: number, shapes: Shape[]][] {
  const groups = new Map<number, Shape[]>();
  for (const { value, shape } of shapes) {
    const group = groups.get(value);
    if (group) group.push(shape);
    else groups.set(value, [shape]);
  }
  return [...groups].sort(([one], [other]) => one - other);
}

export interface FeatureResult {
  geojson: GeoJSON.FeatureCollection;
  summary: RasterOpSummary;
}

const summaryOf = (count: number, length: number | null): RasterOpSummary => ({
  kind: 'features',
  count,
  length_metres: length,
  cost: null,
  walking_seconds: null,
});

export async function contourFeatures(flat: Float64Array, raster: LocalRaster, job: ToolJob): Promise<FeatureResult> {
  const reader = readerOf(flat);
  const levels: number[] = [];
  const lines: [number, number][][] = [];
  while (!reader.isAtEnd()) {
    levels.push(reader.next());
    lines.push(reader.places(reader.next()));
  }
  const drawn = await lonLatOf(lines, raster, job);
  const isMetres = raster.unit === 'metres';
  const lengthOf = (index: number) => {
    const [cells, places] = [lines[index], drawn[index]];
    let length = 0;
    for (let point = 1; point < cells.length; point++) {
      length += isMetres
        ? Math.hypot(cells[point][0] - cells[point - 1][0], cells[point][1] - cells[point - 1][1]) * job.cellSize
        : metresBetween(places[point - 1], places[point]);
    }
    return length;
  };
  const features = grouped(levels.map((value, index) => ({ value, shape: drawn[index] }))).map(
    ([elevation, coordinates]): GeoJSON.Feature => ({
      type: 'Feature',
      properties: { elevation },
      geometry: { type: 'MultiLineString', coordinates },
    }),
  );
  const length = lines.reduce((sum, _, index) => sum + lengthOf(index), 0);
  return {
    geojson: { type: 'FeatureCollection', features },
    summary: summaryOf(features.length, features.length > 0 ? length : null),
  };
}

export async function outlineFeatures(flat: Float64Array, raster: LocalRaster, job: ToolJob): Promise<FeatureResult> {
  const reader = readerOf(flat);
  const areas: { value: number; ringCount: number }[] = [];
  const rings: [number, number][][] = [];
  while (!reader.isAtEnd()) {
    const [value, ringCount] = [reader.next(), reader.next()];
    areas.push({ value, ringCount });
    for (let ring = 0; ring < ringCount; ring++) rings.push(reader.places(reader.next()));
  }
  const drawn = await lonLatOf(rings, raster, job);
  let next = 0;
  const shapes = areas.map(({ value, ringCount }) => {
    const shape = drawn.slice(next, next + ringCount);
    next += ringCount;
    return { value, shape };
  });
  const features = grouped(shapes).map(
    ([value, coordinates]): GeoJSON.Feature => ({
      type: 'Feature',
      properties: { value },
      geometry: { type: 'MultiPolygon', coordinates },
    }),
  );
  return { geojson: { type: 'FeatureCollection', features }, summary: summaryOf(features.length, null) };
}
