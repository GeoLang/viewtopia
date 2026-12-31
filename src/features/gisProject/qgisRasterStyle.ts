import { childrenNamed, firstChild } from '../symbology/qmlStyle';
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

const numberIn = (element: Element | null, name: string): number | null => {
  const text = element?.getAttribute(name) ?? '';
  return text !== '' && Number.isFinite(Number(text)) ? Number(text) : null;
};

const childNumber = (parent: Element | null, name: string): number | null => {
  const text = firstChild(parent, name)?.textContent?.trim() ?? '';
  return text !== '' && Number.isFinite(Number(text)) ? Number(text) : null;
};

// json has no infinity, which qgis writes for the last class
const stopValue = (text: string) => (/^\+?inf$/i.test(text) ? Number.MAX_VALUE : Number(text));

function valueColors(entries: Element[]): ValueColor[] {
  return entries.flatMap((entry) => {
    const value = stopValue(entry.getAttribute('value') ?? '');
    const color = entry.getAttribute('color') ?? '';
    if (Number.isNaN(value) || !/^#[0-9a-f]{6}$/i.test(color)) return [];
    return [[value, withAlpha(color, (numberIn(entry, 'alpha') ?? 255) / 255)] satisfies ValueColor];
  });
}

const MATCHING = { INTERPOLATED: 'between', DISCRETE: 'up_to', EXACT: 'exact' } as const;

function clearRanges(layer: Element, renderer: Element, band: number): ClearRange[] {
  const noData = childrenNamed(firstChild(layer, 'noData'), 'noDataList')
    .filter((list) => numberIn(list, 'bandNo') === band)
    .flatMap((list) => childrenNamed(list, 'noDataRange'))
    .map((range) => [numberIn(range, 'min'), numberIn(range, 'max')]);
  const fullyTransparent = childrenNamed(
    firstChild(firstChild(renderer, 'rasterTransparency'), 'singleValuePixelList'),
    'pixelListEntry',
  )
    .filter((entry) => numberIn(entry, 'percentTransparent') === 100)
    .map((entry) => [numberIn(entry, 'min'), numberIn(entry, 'max')]);
  return [...noData, ...fullyTransparent].flatMap(([low, high]) =>
    low !== null && high !== null ? [[low, high] satisfies ClearRange] : [],
  );
}

function contrastOf(element: Element | null): { low: number; high: number } | null {
  const low = childNumber(element, 'minValue');
  const high = childNumber(element, 'maxValue');
  const isStretched = firstChild(element, 'algorithm')?.textContent?.trim() !== 'NoEnhancement';
  return isStretched && low !== null && high !== null && high > low ? { low, high } : null;
}

const beyond = ([[low]]: ValueColor[], high: number): ClearRange[] => [
  [-Number.MAX_VALUE, low - Math.abs(low) * 1e-5 - Number.MIN_VALUE],
  [high + Math.abs(high) * 1e-5 + Number.MIN_VALUE, Number.MAX_VALUE],
];

function grayStyle(renderer: Element, clear: (band: number) => ClearRange[]): RasterStyle {
  const band = numberIn(renderer, 'grayBand') ?? 1;
  const colors = renderer.getAttribute('gradient') === 'WhiteToBlack' ? [WHITE, BLACK] : [BLACK, WHITE];
  const contrast = contrastOf(firstChild(renderer, 'contrastEnhancement'));
  if (!contrast) return { kind: 'stretch', band, colors, clear: clear(band) };
  const { low, high } = contrast;
  return { kind: 'values', band, matching: 'between', colors: [[low, colors[0]], [high, colors[1]]], clear: clear(band) };
}

function pseudocolorStyle(renderer: Element, clear: (band: number) => ClearRange[]): RasterStyle | null {
  const band = numberIn(renderer, 'band') ?? 1;
  const shader = renderer.getElementsByTagName('colorrampshader')[0];
  const colors = valueColors(childrenNamed(shader ?? null, 'item')).sort(([one], [other]) => one - other);
  if (!shader || colors.length === 0) return null;
  const type = shader.getAttribute('colorRampType') ?? 'INTERPOLATED';
  const matching = MATCHING[type as keyof typeof MATCHING] ?? 'between';
  const isClipped = matching === 'between' && shader.getAttribute('clip') === '1';
  const outside = isClipped ? beyond(colors, colors[colors.length - 1][0]) : [];
  return { kind: 'values', band, matching, colors, clear: [...clear(band), ...outside] };
}

function rgbStyle(renderer: Element, clear: (band: number) => ClearRange[]): RasterStyle | null {
  const channels = ['red', 'green', 'blue'].map((name): ChannelStyle | null => {
    const band = numberIn(renderer, `${name}Band`);
    if (band === null || band < 1) return null;
    return { band, ...contrastOf(firstChild(renderer, `${name}ContrastEnhancement`)) };
  });
  const [red, green, blue] = channels;
  if (!red || !green || !blue) return null;
  return { kind: 'rgb', channels: [red, green, blue], clear: clear(red.band) };
}

function schemeOf(renderer: Element, clear: (band: number) => ClearRange[]): RasterStyle | null {
  switch (renderer.getAttribute('type')) {
    case 'singlebandgray':
      return grayStyle(renderer, clear);
    case 'singlebandpseudocolor':
      return pseudocolorStyle(renderer, clear);
    case 'multibandcolor':
      return rgbStyle(renderer, clear);
    case 'paletted': {
      const band = numberIn(renderer, 'band') ?? 1;
      const colors = valueColors(childrenNamed(firstChild(renderer, 'colorPalette'), 'paletteEntry'));
      return colors.length > 0 ? { kind: 'values', band, matching: 'exact', colors, clear: clear(band) } : null;
    }
    default:
      return null;
  }
}

export function qgisRasterStyle(layer: Element): ReadRasterStyle {
  const renderer = layer.getElementsByTagName('rasterrenderer')[0];
  const type = renderer?.getAttribute('type');
  if (!renderer || !type || type === 'singlebandcolordata') return { style: null, losses: [] };
  const style = schemeOf(renderer, (band) => clearRanges(layer, renderer, band));
  return { style, losses: style ? [] : [`The style is dropped, it is of the type ${type}.`] };
}
