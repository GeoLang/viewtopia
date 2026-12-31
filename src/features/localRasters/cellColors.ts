import { BLACK, WHITE, type ClearRange, type RasterStyle, type ValueColor } from '../gisProject/rasterStyle';
import type { LayerLegendEntry } from '../symbology/layerLegend';
import type { RasterFile } from './rasterFile';

export type Rgba = [red: number, green: number, blue: number, opacity: number];
export type ValueRange = [low: number, high: number];

type Matching = Extract<RasterStyle, { kind: 'values' }>['matching'];
type Stop = [value: number, color: Rgba];
type ColorOfCell = (valueIn: (band: number) => number) => Rgba | null;

export interface CellColors {
  // bands counted from 0
  colorOf: ColorOfCell;
  legend: LayerLegendEntry[];
}

const COLOR_BANDS = 3;
// project files write fewer digits than a cell of 32 bits has
const isSameValue = (one: number, other: number) =>
  Math.abs(one - other) <= Math.max(Math.abs(one), Math.abs(other)) * 1e-6;

function rgbaOf(color: string): Rgba {
  const channels = [0, 2, 4, 6].map((at) => Number.parseInt(color.slice(at, at + 2), 16));
  return channels as Rgba;
}

function channelOf(value: number, [low, high]: ValueRange): number {
  if (Number.isNaN(value)) return 0;
  const share = (value - low) / Math.max(high - low, Number.EPSILON);
  return Math.round(Math.min(1, Math.max(0, share)) * 255);
}

function firstStopFrom(value: number, stops: Stop[]): number {
  let [low, high] = [0, stops.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (stops[middle][0] < value) low = middle + 1;
    else high = middle;
  }
  return low;
}

function colorOfValue(value: number, matching: Matching, stops: Stop[]): Rgba | null {
  const above = firstStopFrom(value, stops);
  const [below, from] = [stops[above - 1], stops[above]] as (Stop | undefined)[];
  switch (matching) {
    case 'exact':
      return [below, from].find((stop) => stop && isSameValue(stop[0], value))?.[1] ?? null;
    case 'up_to':
      return below && isSameValue(below[0], value) ? below[1] : (from?.[1] ?? null);
    case 'between': {
      if (!below) return stops[0][1];
      if (!from) return below[1];
      const share = (value - below[0]) / (from[0] - below[0]);
      return below[1].map((channel, index) => Math.round(channel + (from[1][index] - channel) * share)) as Rgba;
    }
  }
}

const isClear = (value: number, clear: ClearRange[]) =>
  Number.isNaN(value) ||
  clear.some(([low, high]) => (value >= low && value <= high) || isSameValue(value, low) || isSameValue(value, high));

const cssColor = ([red, green, blue, opacity]: Rgba) => `rgba(${red}, ${green}, ${blue}, ${opacity / 255})`;
const labelOf = (value: number) => value.toLocaleString('en', { maximumSignificantDigits: 6 });

const MOST_LEGEND_ROWS = 50;
const LEGEND_STEPS = 5;

function legendOf(matching: Matching, stops: Stop[]): LayerLegendEntry[] {
  if (matching !== 'between') {
    if (stops.length > MOST_LEGEND_ROWS) return [];
    return stops.map(([value, color], index) => {
      if (matching === 'exact') return { color: cssColor(color), label: labelOf(value) };
      const isLast = value === Number.MAX_VALUE;
      const label = isLast ? `Above ${labelOf(stops[index - 1]?.[0] ?? 0)}` : `Up to ${labelOf(value)}`;
      return { color: cssColor(color), label };
    });
  }
  const [low, high] = [stops[0][0], stops[stops.length - 1][0]];
  if (low === high) return [{ color: cssColor(stops[0][1]), label: labelOf(low) }];
  return Array.from({ length: LEGEND_STEPS }, (_, step) => {
    const value = low + ((high - low) * step) / (LEGEND_STEPS - 1);
    return { color: cssColor(colorOfValue(value, matching, stops) ?? [0, 0, 0, 0]), label: labelOf(value) };
  });
}

function byValue(band: number, matching: Matching, colors: ValueColor[], clear: ClearRange[]): CellColors {
  const stops = colors.map(([value, color]): Stop => [value, rgbaOf(color)]).sort(([one], [other]) => one - other);
  if (stops.length === 0) throw new Error('The style of the raster has no colours.');
  return {
    legend: legendOf(matching, stops),
    colorOf: (valueIn) => {
      const value = valueIn(band);
      return isClear(value, clear) ? null : colorOfValue(value, matching, stops);
    },
  };
}

function byChannel(channels: { band: number; range: ValueRange }[], clear: ClearRange[]): CellColors {
  return {
    legend: [],
    colorOf: (valueIn) => {
      const values = channels.map(({ band }) => valueIn(band));
      if (values.every((value) => isClear(value, clear))) return null;
      const [red, green, blue] = values.map((value, index) => channelOf(value, channels[index].range));
      return [red, green, blue, 255];
    },
  };
}

function byPalette(palette: NonNullable<RasterFile['palette']>): CellColors {
  return {
    legend: [],
    colorOf: (valueIn) => {
      const color = palette[valueIn(0)];
      return color ? [...color, 255] : null;
    },
  };
}

type RangeOf = (bands: number[]) => Promise<ValueRange>;

async function schemeOf(style: RasterStyle | null, file: RasterFile, rangeOf: RangeOf): Promise<CellColors> {
  const indexOf = (band: number) => {
    if (band < 1 || band > file.bandCount) {
      throw new Error(`The style reads band ${band}, and the file has ${file.bandCount}.`);
    }
    return band - 1;
  };
  const stretched = async (band: number, colors: string[], clear: ClearRange[]) => {
    const [low, high] = await rangeOf([band]);
    const step = (high - low) / Math.max(1, colors.length - 1);
    return byValue(band, 'between', colors.map((color, index) => [low + step * index, color]), clear);
  };
  switch (style?.kind) {
    case 'values':
      return byValue(indexOf(style.band), style.matching, style.colors, style.clear);
    case 'stretch':
      return stretched(indexOf(style.band), style.colors, style.clear);
    case 'rgb': {
      const channels = style.channels.map(async ({ band, low, high }) => {
        const index = indexOf(band);
        const range: ValueRange = low !== undefined && high !== undefined ? [low, high] : await rangeOf([index]);
        return { band: index, range };
      });
      return byChannel(await Promise.all(channels), style.clear);
    }
  }
  if (file.palette) return byPalette(file.palette);
  if (file.bandCount < COLOR_BANDS) return stretched(0, file.isWhiteZero ? [WHITE, BLACK] : [BLACK, WHITE], []);
  const range = await rangeOf([0, 1, 2]);
  return byChannel([0, 1, 2].map((band) => ({ band, range })), []);
}

const OPAQUE: Partial<Record<RasterFile['format'], number>> = { u8: 255, i8: 127, u16: 65535, i16: 32767, u32: 2 ** 32 - 1, i32: 2 ** 31 - 1 };

export async function cellColors(style: RasterStyle | null, file: RasterFile, rangeOf: RangeOf): Promise<CellColors> {
  const scheme = await schemeOf(style, file, rangeOf);
  const { alphaBand } = file;
  if (alphaBand === null) return scheme;
  const opaque = OPAQUE[file.format] ?? 1;
  return {
    ...scheme,
    colorOf: (valueIn) => {
      const color = scheme.colorOf(valueIn);
      if (!color) return null;
      const covered = channelOf(valueIn(alphaBand), [0, opaque]);
      return [color[0], color[1], color[2], Math.floor((color[3] * covered) / 255)];
    },
  };
}
