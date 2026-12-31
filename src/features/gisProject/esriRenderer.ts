import type { LayerBounds } from '../../hooks/agentLayerBounds';
import { PIXELS_PER_POINT, roundedPixels, type ClassSymbol, type SymbolSize, type Symbology } from '../symbology/symbology';
import { plainStyle, type GisProjectMap, type LayerStyle } from './gisProject';

export type Json = Record<string, unknown>;

export const asObject = (value: unknown): Json | null =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : null;
export const asObjects = (value: unknown): Json[] =>
  Array.isArray(value) ? value.map(asObject).filter((entry) => entry !== null) : [];
export const asText = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null);
export const asNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

interface Paint {
  symbol: ClassSymbol;
  sizeLosses: string[];
  alpha: number;
  isHollow: boolean;
}

interface RendererClass {
  values: string[];
  upperBound: number | null;
  paint: Paint | null;
}

interface ClassedRenderer {
  fields: string[];
  classes: RendererClass[];
  otherwise: Paint | null;
}

const hex = (channels: number[]) =>
  `#${channels.map((channel) => Math.round(Math.min(255, Math.max(0, channel))).toString(16).padStart(2, '0')).join('')}`;

export function hsvToRgb(hue: number, saturation: number, value: number): number[] {
  const channel = (offset: number) => {
    const k = (offset + hue / 60) % 6;
    return 255 * (value / 100) * (1 - (saturation / 100) * Math.max(0, Math.min(k, 4 - k, 1)));
  };
  return [channel(5), channel(3), channel(1)];
}

function hslToRgb(hue: number, saturation: number, lightness: number): number[] {
  const light = lightness / 100;
  const chroma = (saturation / 100) * Math.min(light, 1 - light);
  const channel = (offset: number) => {
    const k = (offset + hue / 30) % 12;
    return 255 * (light - chroma * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return [channel(0), channel(8), channel(4)];
}

const cmykToRgb = ([cyan, magenta, yellow, black]: number[]) =>
  [cyan, magenta, yellow].map((ink) => 255 * (1 - ink / 100) * (1 - black / 100));

function labToRgb([lightness, a, b]: number[]): number[] {
  const y = (lightness + 16) / 116;
  const linear = (t: number) => (t > 6 / 29 ? t ** 3 : 3 * (6 / 29) ** 2 * (t - 4 / 29));
  // the white point is D65, as in srgb
  const [cieX, cieY, cieZ] = [0.95047 * linear(y + a / 500), linear(y), 1.08883 * linear(y - b / 200)];
  return [
    3.2406 * cieX - 1.5372 * cieY - 0.4986 * cieZ,
    -0.9689 * cieX + 1.8758 * cieY + 0.0415 * cieZ,
    0.0557 * cieX - 0.204 * cieY + 1.057 * cieZ,
  ].map((channel) => 255 * (channel <= 0.0031308 ? 12.92 * channel : 1.055 * channel ** (1 / 2.4) - 0.055));
}

interface SolidColor {
  color: string;
  alpha: number;
}

export function cimColor(color: Json | null): SolidColor | null {
  const values = Array.isArray(color?.values) ? color.values.map(Number) : [];
  if (!values.length || !values.every(Number.isFinite)) return null;
  // the last number of a cim color is its opacity in percent
  const channels = values.slice(0, -1);
  const alpha = values[values.length - 1] / 100;
  switch (color?.type) {
    case 'CIMRGBColor':
      return { color: hex(channels), alpha };
    case 'CIMGrayColor':
      return { color: hex([channels[0], channels[0], channels[0]]), alpha };
    case 'CIMCMYKColor':
      return { color: hex(cmykToRgb(channels)), alpha };
    case 'CIMLABColor':
      return { color: hex(labToRgb(channels)), alpha };
    case 'CIMHSVColor':
      return { color: hex(hsvToRgb(channels[0], channels[1], channels[2])), alpha };
    case 'CIMHSLColor':
      return { color: hex(hslToRgb(channels[0], channels[1], channels[2])), alpha };
    default:
      return null;
  }
}

const pointSize = (points: number | null): SymbolSize =>
  points === null ? {} : { radius: roundedPixels((points * PIXELS_PER_POINT) / 2) };
const lineSize = (points: number | null): SymbolSize =>
  points === null ? {} : { lineWidth: roundedPixels(points * PIXELS_PER_POINT) };

const MAP_UNITS_LOSS = 'Sizes in map units are dropped.';
const SIZE_BY_COLUMN_LOSS = 'Sizes that follow a column are dropped, every feature has the fixed size of its symbol.';

function cimPaint(reference: unknown): Paint | null {
  const given = asObject(reference);
  const symbol = asObject(given?.symbol) ?? given;
  const symbolLayers = asObjects(symbol?.symbolLayers).filter(({ enable }) => enable !== false);
  const isInMapUnits = symbol?.useRealWorldSymbolSizes === true;
  const hasSizeOverride = asObjects(given?.primitiveOverrides).some(({ propertyName }) =>
    ['Size', 'Width'].includes(String(propertyName)),
  );
  const sizeLosses = [
    ...(isInMapUnits ? [MAP_UNITS_LOSS] : []),
    ...(hasSizeOverride ? [SIZE_BY_COLUMN_LOSS] : []),
  ];
  const painted = ({ color, alpha }: SolidColor, size: SymbolSize, isHollow = false): Paint => ({
    symbol: { color, ...(isInMapUnits ? {} : size) },
    sizeLosses,
    alpha,
    isHollow,
  });
  const solid = (type: string) =>
    symbolLayers
      .filter((layer) => layer.type === type)
      .flatMap((layer) => {
        const color = cimColor(asObject(layer.color));
        return color && color.alpha > 0 ? [{ color, width: asNumber(layer.width) }] : [];
      })[0];
  if (symbol?.type === 'CIMPolygonSymbol') {
    const fill = solid('CIMSolidFill');
    const outline = solid('CIMSolidStroke');
    const size = lineSize(outline ? outline.width : 0);
    if (fill) return painted(fill.color, size);
    return outline ? painted(outline.color, size, true) : null;
  }
  if (symbol?.type === 'CIMLineSymbol') {
    const stroke = solid('CIMSolidStroke');
    return stroke ? painted(stroke.color, lineSize(stroke.width)) : null;
  }
  for (const marker of symbolLayers) {
    const shapes = [marker, ...asObjects(marker.markerGraphics)];
    const paint = shapes.map((shape) => cimPaint(asObject(shape.symbol))).find((found) => found !== null);
    if (paint) return painted({ color: paint.symbol.color, alpha: paint.alpha }, pointSize(asNumber(marker.size)));
  }
  return null;
}

function restColor(color: unknown): SolidColor | null {
  if (!Array.isArray(color) || color.length < 3) return null;
  const [red, green, blue, alpha = 255] = color.map(Number);
  return alpha > 0 ? { color: hex([red, green, blue]), alpha: alpha / 255 } : null;
}

function restSize(symbol: Json | null): SymbolSize {
  switch (symbol?.type) {
    case 'esriSMS':
      return pointSize(asNumber(symbol.size));
    case 'esriSLS':
      return lineSize(asNumber(symbol.width));
    case 'esriSFS': {
      const outline = asObject(symbol.outline);
      const isDrawn = outline && outline.style !== 'esriSLSNull' && restColor(outline.color);
      return isDrawn ? lineSize(asNumber(outline.width)) : { lineWidth: 0 };
    }
    default:
      return {};
  }
}

function restPaint(value: unknown): Paint | null {
  const symbol = asObject(value);
  if (symbol?.type === 'CIMSymbolReference') return cimPaint(symbol);
  const size = restSize(symbol);
  const painted = ({ color, alpha }: SolidColor, isHollow: boolean): Paint => ({
    symbol: { color, ...size },
    sizeLosses: [],
    alpha,
    isHollow,
  });
  const own = symbol?.style === 'esriSFSNull' ? null : restColor(symbol?.color);
  if (own) return painted(own, false);
  const outline = restColor(asObject(symbol?.outline)?.color);
  return outline ? painted(outline, symbol?.type === 'esriSFS') : null;
}

// esri classes include their upper bound, and the first rule that matches wins
function classRules({ fields, classes }: ClassedRenderer): Symbology | null {
  const rules = classes.flatMap(({ paint, upperBound }) =>
    paint && upperBound !== null
      ? [{ field: fields[0], op: '<=' as const, value: String(upperBound), ...paint.symbol }]
      : [],
  );
  return rules.length > 0 && rules.length === classes.length ? { kind: 'rules', rules } : null;
}

function categorized({ fields, classes }: ClassedRenderer): Symbology | null {
  const categories = classes.flatMap(({ values, paint }) =>
    paint ? values.map((value) => ({ value, ...paint.symbol })) : [],
  );
  return categories.length > 0 ? { kind: 'categorized', field: fields[0], categories } : null;
}

const DETAILS_DROPPED = 'Symbol shapes, outline colours and patterns are dropped.';

interface EsriStyle {
  style: LayerStyle;
  alpha: number;
}

function colorAndSize(paint: Paint | null): Pick<LayerStyle, 'color' | 'size'> {
  if (!paint) return { color: null, size: {} };
  const { color, ...size } = paint.symbol;
  return { color, size };
}

function singleStyle(paint: Paint | null): EsriStyle {
  const losses = paint ? [DETAILS_DROPPED, ...paint.sizeLosses] : ['The symbol is dropped, it has no single colour.'];
  return {
    style: { ...plainStyle(), ...colorAndSize(paint), isHollow: paint?.isHollow ?? false, losses },
    alpha: paint?.alpha ?? 1,
  };
}

function classedStyle(renderer: ClassedRenderer, build: (renderer: ClassedRenderer) => Symbology | null): EsriStyle {
  const { fields, classes, otherwise } = renderer;
  const symbology = fields.length === 1 ? build(renderer) : null;
  const first = otherwise ?? classes.find(({ paint }) => paint)?.paint ?? null;
  const reason = fields.length === 1 ? 'a class has no single colour' : 'they use several columns or an expression';
  return {
    style: {
      ...plainStyle(),
      ...colorAndSize(first),
      symbology,
      losses: [
        symbology ? DETAILS_DROPPED : `The classes are dropped, ${reason}.`,
        ...new Set(classes.flatMap(({ paint }) => paint?.sizeLosses ?? [])),
      ],
    },
    alpha: first?.alpha ?? 1,
  };
}

function unreadStyle(type: unknown): EsriStyle {
  return { style: { ...plainStyle(), losses: [`The style is dropped, ${String(type)} is not read.`] }, alpha: 1 };
}

const isNormalized = (type: unknown) => !['Nothing', 'esriNormalizeNone', undefined, null].includes(type as string);

function withSizeByColumn(read: EsriStyle, isSizedByColumn: boolean): EsriStyle {
  if (!isSizedByColumn) return read;
  const losses = [...new Set([...read.style.losses, SIZE_BY_COLUMN_LOSS])];
  return { ...read, style: { ...read.style, losses } };
}

export function cimStyle(renderer: Json | null): EsriStyle {
  if (!renderer) return { style: plainStyle(), alpha: 1 };
  const isSizedByColumn = asObjects(renderer.visualVariables).some(({ type }) => type === 'CIMSizeVisualVariable');
  return withSizeByColumn(cimRendererStyle(renderer), isSizedByColumn);
}

function cimRendererStyle(renderer: Json): EsriStyle {
  const otherwise = renderer.useDefaultSymbol === false ? null : cimPaint(renderer.defaultSymbol);
  switch (renderer.type) {
    case 'CIMSimpleRenderer':
      return singleStyle(cimPaint(renderer.symbol));
    case 'CIMUniqueValueRenderer':
      return classedStyle(
        {
          fields: renderer.valueExpressionInfo ? [] : ((renderer.fields as string[] | undefined) ?? []),
          classes: asObjects(renderer.groups)
            .flatMap((group) => asObjects(group.classes))
            .filter(({ visible }) => visible !== false)
            .map(({ values, symbol }) => ({
              values: asObjects(values).flatMap(({ fieldValues }) => (fieldValues as string[] | undefined) ?? []),
              upperBound: null,
              paint: cimPaint(symbol),
            })),
          otherwise,
        },
        categorized,
      );
    case 'CIMClassBreaksRenderer': {
      const field = asText(renderer.field);
      const isPlain = field && !renderer.valueExpressionInfo && !isNormalized(renderer.normalizationType);
      return classedStyle(
        {
          fields: isPlain ? [field] : [],
          // cim json leaves out numbers that are zero
          classes: asObjects(renderer.breaks).map(({ upperBound, symbol }) => ({
            values: [],
            upperBound: asNumber(upperBound) ?? 0,
            paint: cimPaint(symbol),
          })),
          otherwise,
        },
        classRules,
      );
    }
    default:
      return unreadStyle(renderer.type);
  }
}

function uniqueInfos(renderer: Json): Json[] {
  const grouped = asObjects(renderer.uniqueValueGroups).flatMap((group) => asObjects(group.classes));
  return grouped.length > 0 ? grouped : asObjects(renderer.uniqueValueInfos);
}

export function restStyle(renderer: Json | null): EsriStyle {
  if (!renderer) return { style: plainStyle(), alpha: 1 };
  const isSizedByColumn = asObjects(renderer.visualVariables).some(
    // arcgis adds a size by map scale to outlines
    ({ type, target }) => type === 'sizeInfo' && target !== 'outline',
  );
  return withSizeByColumn(restRendererStyle(renderer), isSizedByColumn);
}

function restRendererStyle(renderer: Json): EsriStyle {
  const otherwise = restPaint(renderer.defaultSymbol);
  switch (renderer.type) {
    case 'simple':
      return singleStyle(restPaint(renderer.symbol));
    case 'uniqueValue':
      return classedStyle(
        {
          fields: renderer.valueExpression
            ? []
            : [renderer.field1, renderer.field2, renderer.field3].flatMap((field) => asText(field) ?? []),
          classes: uniqueInfos(renderer).map(({ value, values, symbol }) => ({
            values: Array.isArray(values) ? values.map(([first]) => String(first)) : [String(value)],
            upperBound: null,
            paint: restPaint(symbol),
          })),
          otherwise,
        },
        categorized,
      );
    case 'classBreaks': {
      const field = asText(renderer.field);
      const isPlain = field && !renderer.valueExpression && !isNormalized(renderer.normalizationType);
      return classedStyle(
        {
          fields: isPlain ? [field] : [],
          classes: asObjects(renderer.classBreakInfos).map(({ classMaxValue, symbol }) => ({
            values: [],
            upperBound: asNumber(classMaxValue),
            paint: restPaint(symbol),
          })),
          otherwise,
        },
        classRules,
      );
    }
    default:
      return unreadStyle(renderer.type);
  }
}

export function labelColumn(expression: string | null): { labelField: string | null; losses: string[] } {
  if (!expression) return { labelField: null, losses: [] };
  const column =
    /^\s*(?:return\s+)?\$feature(?:\.(\w+)|\[["']([^"']+)["']\])\s*;?\s*$/.exec(expression) ??
    /^\s*[[{]([^\]}]+)[\]}]\s*$/.exec(expression);
  const labelField = column?.[1] ?? column?.[2] ?? null;
  return labelField
    ? { labelField, losses: [] }
    : { labelField: null, losses: [`The labels are dropped, they are an expression: ${expression.trim()}`] };
}

// esri gives codes over 32767 to its own systems, apart from web mercator, whose latestWkid is 3857
const LARGEST_EPSG_CODE = 32767;

export function esriExtent(value: unknown): GisProjectMap['extent'] {
  const extent = asObject(value);
  const reference = asObject(extent?.spatialReference);
  const code = asNumber(reference?.latestWkid) ?? asNumber(reference?.wkid);
  const bounds = [extent?.xmin, extent?.ymin, extent?.xmax, extent?.ymax].flatMap((edge) => asNumber(edge) ?? []);
  if (!code || bounds.length !== 4) return null;
  const crs = `${code > LARGEST_EPSG_CODE ? 'ESRI' : 'EPSG'}:${code}`;
  return { bounds: bounds as LayerBounds, crs };
}
