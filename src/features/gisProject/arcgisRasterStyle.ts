import { asNumber, asObject, asObjects, asText, cimColor, type Json } from './esriRenderer';
import {
  BLACK,
  WHITE,
  withAlpha,
  type ChannelStyle,
  type ClearRange,
  type RasterStyle,
  type ReadRasterStyle,
  type ValueColor,
} from './rasterStyle';

const colorOf = (value: unknown): string | null => {
  const read = cimColor(asObject(value));
  return read && withAlpha(read.color, read.alpha);
};

function rampColors(ramp: Json | null): string[] {
  if (!ramp) return [];
  if (ramp.type === 'CIMMultipartColorRamp') {
    const colors = asObjects(ramp.colorRamps).flatMap(rampColors);
    return colors.filter((color, index) => color !== colors[index - 1]);
  }
  const given = Array.isArray(ramp.colors) ? ramp.colors : [ramp.fromColor, ramp.toColor];
  return given.map(colorOf).filter((color) => color !== null);
}

const bandOf = (index: unknown) => Math.max(0, asNumber(index) ?? 0) + 1;

// the project has the numbers of the file only for some stretches
function rangeOf(colorizer: Json, stats: unknown, color: '' | 'Red' | 'Green' | 'Blue'): { low: number; high: number } | null {
  const statistics = asObject(stats);
  const hasOwnRange = colorizer.useCustomStretchMinMax === true;
  if (!hasOwnRange && colorizer.stretchType === 'None') return null;
  let low = asNumber(hasOwnRange ? colorizer[`customStretchMin${color}`] : statistics?.min);
  let high = asNumber(hasOwnRange ? colorizer[`customStretchMax${color}`] : statistics?.max);
  if (low === null || high === null) return null;
  const mean = asNumber(statistics?.mean);
  const deviation = asNumber(statistics?.stddev);
  const isByDeviation = !hasOwnRange && colorizer.stretchType === 'StandardDeviations';
  if (isByDeviation && mean !== null && deviation !== null) {
    const reach = deviation * (asNumber(colorizer.standardDeviationParam) ?? asNumber(colorizer.standardDeviationsParam) ?? 2);
    low = Math.max(low, mean - reach);
    high = Math.min(high, mean + reach);
  }
  return high > low ? { low, high } : null;
}

const PLAIN_STRETCHES = ['MinimumMaximum', 'None', 'StandardDeviations'];

function stretchLosses(colorizer: Json): string[] {
  const type = asText(colorizer.stretchType);
  const isPlain = type === null || PLAIN_STRETCHES.includes(type) || colorizer.useCustomStretchMinMax === true;
  return isPlain ? [] : [`The stretch ${type} is dropped, the colours run from the lowest value to the highest.`];
}

function stretchStyle(colorizer: Json): RasterStyle {
  const band = bandOf(colorizer.bandIndex);
  const ramp = rampColors(asObject(colorizer.colorRamp));
  const ascending = ramp.length > 1 ? ramp : [BLACK, WHITE];
  const colors = colorizer.invert === true ? [...ascending].reverse() : ascending;
  const background = colorizer.displayBackgroundValue === true ? asNumber(colorizer.backgroundValue) : null;
  const clear: ClearRange[] = background === null ? [] : [[background, background]];
  const range = rangeOf(colorizer, colorizer.stretchStats, '');
  if (!range) return { kind: 'stretch', band, colors, clear };
  const step = (range.high - range.low) / (colors.length - 1);
  const placed = colors.map((color, index): ValueColor => [range.low + step * index, color]);
  return { kind: 'values', band, matching: 'between', colors: placed, clear };
}

function rgbStyle(colorizer: Json): RasterStyle {
  const channel = (name: 'Red' | 'Green' | 'Blue'): ChannelStyle => ({
    band: bandOf(colorizer[`${name.toLowerCase()}BandIndex`]),
    ...rangeOf(colorizer, colorizer[`stretchStats${name}`], name),
  });
  return { kind: 'rgb', channels: [channel('Red'), channel('Green'), channel('Blue')], clear: [] };
}

function classifiedStyle(colorizer: Json): RasterStyle {
  const colors = asObjects(colorizer.classBreaks).flatMap((entry): ValueColor[] => {
    const upperBound = asNumber(entry.upperBound);
    const color = colorOf(entry.color);
    return upperBound !== null && color ? [[upperBound, color]] : [];
  });
  return { kind: 'values', band: 1, matching: 'up_to', colors, clear: [] };
}

function exactStyle(band: number, colors: ValueColor[]): RasterStyle {
  return { kind: 'values', band, matching: 'exact', colors, clear: [] };
}

function colorMapStyle(colorizer: Json): RasterStyle {
  const values = Array.isArray(colorizer.values) ? colorizer.values.map(Number) : null;
  const given = Array.isArray(colorizer.colors) ? colorizer.colors : [];
  const colors = given.flatMap((entry, index): ValueColor[] => {
    const color = colorOf(entry);
    return color ? [[values?.[index] ?? index, color]] : [];
  });
  return exactStyle(bandOf(colorizer.bandID), colors);
}

function uniqueValueStyle(colorizer: Json): ReadRasterStyle {
  const field = asText(colorizer.fieldName) ?? 'Value';
  if (field.toLowerCase() !== 'value') {
    return { style: null, losses: [`The classes are dropped, they are names in the column ${field} of the raster's table.`] };
  }
  const classes = asObjects(colorizer.groups).flatMap((group) => asObjects(group.classes));
  const colors = classes
    .filter(({ visible }) => visible !== false)
    .flatMap((entry): ValueColor[] => {
      const color = colorOf(entry.color);
      const values = Array.isArray(entry.values) ? entry.values.map(Number).filter(Number.isFinite) : [];
      return color ? values.map((value): ValueColor => [value, color]) : [];
    });
  return { style: exactStyle(1, colors), losses: [] };
}

function schemeOf(colorizer: Json): ReadRasterStyle {
  switch (colorizer.type) {
    case 'CIMRasterStretchColorizer':
      return { style: stretchStyle(colorizer), losses: stretchLosses(colorizer) };
    case 'CIMRasterRGBColorizer':
      return { style: rgbStyle(colorizer), losses: stretchLosses(colorizer) };
    case 'CIMRasterClassifyColorizer':
      return { style: classifiedStyle(colorizer), losses: [] };
    case 'CIMRasterColorMapColorizer':
      return { style: colorMapStyle(colorizer), losses: [] };
    case 'CIMRasterUniqueValueColorizer':
      return uniqueValueStyle(colorizer);
    default:
      return { style: null, losses: [`The style is dropped, it is of the type ${String(colorizer.type)}.`] };
  }
}

export function arcgisRasterStyle(colorizer: Json | null): ReadRasterStyle {
  if (!colorizer) return { style: null, losses: [] };
  const read = schemeOf(colorizer);
  if (read.style?.kind === 'values' && read.style.colors.length === 0) {
    return { style: null, losses: ['The style is dropped, it has no colours.'] };
  }
  return read;
}
