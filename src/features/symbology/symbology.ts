/**
 * Data-driven symbology for agent layers: graduated, categorized, rule-based
 * and expression renderers. The colour is baked into each feature as
 * simplestyle properties (`fill`, `stroke`, `marker-color`), which Cesium's
 * GeoJsonDataSource already honours per feature, and which MapLibre and Leaflet
 * read through a paint expression and a style callback. So one computation here
 * serves all three renderers and none of them needs its own scale. A point
 * radius and a line width ride along the same way, under `marker-radius` and
 * `stroke-width`.
 */
import { generateLegend, sampleRamp } from '../../raster/renderer';
import type { ColorRamp } from '../../raster/types';
import { propertyKeys } from '../../lib/geojsonSources';
import type { AgentLayer } from '../../store/agentLayers';
import {
  completeFeatures,
  type FeatureCondition,
  matchesCondition,
  shownFeatures,
} from '../featureDisplay/featureFilter';
import { evaluateExpression, parseExpression } from './expression';

export const GRADUATED_CLASSES = 5;
export const GRADUATED_RAMP: ColorRamp = 'viridis';

export const CATEGORY_PALETTE = [
  '#4e79a7', '#f28e2b', '#e15759', '#76b7b2', '#59a14f', '#edc948',
  '#b07aa1', '#ff9da7', '#9c755f', '#bab0ac', '#86bcb6', '#d37295',
];

export const COLOR_RAMPS: ColorRamp[] = [
  'viridis', 'magma', 'inferno', 'plasma', 'terrain', 'rdylgn',
  'spectral', 'greens', 'reds', 'blues', 'grays', 'burd',
];

export type StatisticalBreakMethod = 'natural' | 'standard-deviation';
export type BreakMethod = 'equal' | 'quantile' | 'zero-centred' | StatisticalBreakMethod;
export const BREAK_METHODS: BreakMethod[] = [
  'equal',
  'quantile',
  'zero-centred',
  'natural',
  'standard-deviation',
];

export const isStatisticalMethod = (method: BreakMethod): method is StatisticalBreakMethod =>
  method === 'natural' || method === 'standard-deviation';

export interface SymbolSize {
  // screen pixels
  radius?: number;
  // screen pixels, of lines and polygon outlines
  lineWidth?: number;
}

export interface ClassSymbol extends SymbolSize {
  color: string;
}

export interface GraduatedSymbology {
  kind: 'graduated';
  field: string;
  method: BreakMethod;
  ramp: ColorRamp;
  /** Class lower bounds. */
  breaks: number[];
  colors: string[];
  classSizes?: SymbolSize[];
}

export interface Category extends ClassSymbol {
  value: string | number;
}

export interface CategorizedSymbology {
  kind: 'categorized';
  field: string;
  /** Every distinct value of the field; a feature missing it keeps its colour. */
  categories: Category[];
}

export type RuleOp = '==' | '!=' | '<' | '<=' | '>' | '>=';
export const RULE_OPS: RuleOp[] = ['==', '!=', '<', '<=', '>', '>='];

export interface SymbologyRule extends FeatureCondition, ClassSymbol {}

export interface RuleSymbology {
  kind: 'rules';
  /** First match wins; an unmatched feature keeps the layer colour. */
  rules: SymbologyRule[];
}

/** Radius in pixels a point draws at, unless the symbology sizes it. */
export const POINT_RADIUS = 5;

/** Point radii an expression renderer spans by default, low value to high. */
export const EXPRESSION_SIZES: [number, number] = [3, 12];

export const PIXELS_PER_POINT = 96 / 72;

export const roundedPixels = (pixels: number) => Math.round(pixels * 100) / 100;

/** How many places the ramp is sampled at, for the legend and for the class-only formats. */
export const EXPRESSION_STOPS = 5;

/** The per-feature radius, alongside the simplestyle colour keys. */
export const MARKER_RADIUS_KEY = 'marker-radius';

export const STROKE_WIDTH_KEY = 'stroke-width';

export const SIMPLESTYLE_KEYS = [
  'fill',
  'stroke',
  'marker-color',
  'marker-size',
  MARKER_RADIUS_KEY,
  STROKE_WIDTH_KEY,
];

export interface ExpressionSymbology {
  kind: 'expression';
  /** Arithmetic over the feature's properties, in the syntax `expression.ts` reads. */
  expression: string;
  ramp: ColorRamp;
  /** The expression's low and high value over the layer's own features. */
  domain: [number, number];
  /** Point radius at each end of the domain, where the renderer sizes points too. */
  sizes?: [number, number];
}

export type Symbology =
  | GraduatedSymbology
  | CategorizedSymbology
  | RuleSymbology
  | ExpressionSymbology;

const LOCAL_MORAN_SYMBOLOGY: CategorizedSymbology = {
  kind: 'categorized',
  field: 'local_moran_class',
  categories: [
    { value: 'high-high', color: '#ca0020' },
    { value: 'low-low', color: '#0571b0' },
    { value: 'high-low', color: '#f4a582' },
    { value: 'low-high', color: '#92c5de' },
  ],
};

const HOT_SPOT_FIELD = 'gi_star_significant_z';

/** Which simplestyle key carries the colour for a geometry. */
const STYLE_KEYS: Record<GeoJSON.Geometry['type'], string[]> = {
  Point: ['marker-color'],
  MultiPoint: ['marker-color'],
  LineString: ['stroke'],
  MultiLineString: ['stroke'],
  // the outline stays the layer's own colour, so only the fill is shaded
  Polygon: ['fill'],
  MultiPolygon: ['fill'],
  GeometryCollection: ['fill', 'stroke', 'marker-color'],
};

export type GeometryKind = 'point' | 'line' | 'polygon';

const GEOMETRY_KINDS: Record<GeoJSON.Geometry['type'], GeometryKind | null> = {
  Point: 'point',
  MultiPoint: 'point',
  LineString: 'line',
  MultiLineString: 'line',
  Polygon: 'polygon',
  MultiPolygon: 'polygon',
  GeometryCollection: null,
};

/**
 * The kinds of geometry the features hold, for an exchange format that
 * symbolizes each kind separately. A layer with nothing to read counts as
 * polygons, so an export still carries its colours.
 */
export function geometryKinds(geojson: GeoJSON.FeatureCollection): GeometryKind[] {
  const kinds = new Set<GeometryKind>();
  for (const feature of geojson.features) {
    const kind = GEOMETRY_KINDS[feature.geometry?.type];
    if (kind) kinds.add(kind);
  }
  return kinds.size ? [...kinds] : ['polygon'];
}

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function numericValues(geojson: GeoJSON.FeatureCollection, field: string): number[] {
  return geojson.features.map((f) => f.properties?.[field]).filter(isNumber);
}

/**
 * Fields worth a graduated renderer: numeric, and with more than one distinct
 * value. A layer of one polygon carrying every score has nothing to shade, and
 * a dropdown there would only produce a uniform fill.
 */
export function numericFields(layer: AgentLayer): string[] {
  const geojson = completeFeatures(layer);
  return propertyKeys({ id: layer.id, name: layer.name, geojson }).filter(
    (key) => new Set(numericValues(geojson, key)).size > 1,
  );
}

export function distinctValues(geojson: GeoJSON.FeatureCollection, field: string): (string | number)[] {
  const counts = new Map<string | number, number>();
  for (const f of geojson.features) {
    const v = f.properties?.[field];
    if (typeof v !== 'string' && !isNumber(v)) continue;
    counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort(([a, na], [b, nb]) => nb - na || String(a).localeCompare(String(b)))
    .map(([v]) => v);
}

/** Fields with more than one distinct value, each value getting a colour. */
export function categoricalFields(layer: AgentLayer): string[] {
  const geojson = completeFeatures(layer);
  return propertyKeys({ id: layer.id, name: layer.name, geojson }).filter(
    (key) => distinctValues(geojson, key).length > 1,
  );
}

/** Index of the class a value falls in, given the classes' lower bounds. */
export function classOf(value: number, breaks: number[]): number {
  let i = breaks.length - 1;
  while (i > 0 && value < breaks[i]) i--;
  return i;
}

/** A simplestyle colour off a feature, for a renderer that reads them itself. */
export function simplestyleColor(
  feature: Pick<GeoJSON.Feature, 'properties'> | undefined,
  key: string,
  fallback: string,
): string {
  const value = feature?.properties?.[key];
  return typeof value === 'string' ? value : fallback;
}

/** A simplestyle number off a feature, for a renderer that reads them itself. */
export function simplestyleNumber(
  feature: Pick<GeoJSON.Feature, 'properties'> | undefined,
  key: string,
  fallback: number,
): number {
  const value = feature?.properties?.[key];
  return isNumber(value) ? value : fallback;
}

/** A colour ramp sampled at 0..1, in the form the raster legend already writes. */
export function rampColor(ramp: ColorRamp, position: number): string {
  const [red, green, blue] = sampleRamp(ramp, position);
  return `rgb(${red},${green},${blue})`;
}

const RGB_FORM = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i;
const HEX_FORM = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** A colour's channels, in either form an exchange format hands one back. */
export function colorChannels(color: string): [number, number, number] | null {
  const rgb = RGB_FORM.exec(color.trim());
  if (rgb) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  const digits = HEX_FORM.exec(color.trim())?.[1];
  if (!digits) return null;
  const wide = digits.length === 3 ? [...digits].map((d) => d + d).join('') : digits;
  const [red, green, blue] = [0, 2, 4].map((at) => Number.parseInt(wide.slice(at, at + 2), 16));
  return [red, green, blue];
}

function sameColor(left: string, right: string): boolean {
  const one = colorChannels(left);
  const other = colorChannels(right);
  return one !== null && other !== null && String(one) === String(other);
}

/**
 * The ramp these colours are even samples of, where one of ours is. It is how
 * an exchange format that writes colours and no ramp name gets its ramp back.
 */
export function rampOfSamples(colors: string[]): ColorRamp | null {
  if (colors.length < 2) return null;
  return (
    COLOR_RAMPS.find((ramp) =>
      colors.every((color, index) => sameColor(rampColor(ramp, index / (colors.length - 1)), color)),
    ) ?? null
  );
}

/** Where a value sits across the domain, 0..1, clamped to its ends. */
function domainPosition(value: number, [low, high]: [number, number]): number {
  if (high <= low) return 0;
  return Math.min(1, Math.max(0, (value - low) / (high - low)));
}

/** The value a fraction of the way across a low-to-high span. */
export const spanAt = ([low, high]: [number, number], position: number) =>
  low + position * (high - low);

export function buildGraduated(
  layer: AgentLayer,
  field: string,
  method: Exclude<BreakMethod, StatisticalBreakMethod> = 'equal',
  classes: number = GRADUATED_CLASSES,
  ramp: ColorRamp = GRADUATED_RAMP,
): GraduatedSymbology | null {
  const numbers = numericValues(completeFeatures(layer), field);
  if (method === 'zero-centred') {
    const largest = Math.max(0, ...numbers.map(Math.abs));
    if (largest === 0) return null;
    const width = (2 * largest) / classes;
    const breaks = Array.from({ length: classes }, (_, index) => index * width - largest);
    const colors = generateLegend(ramp, -largest, largest, classes).map((entry) => entry.color);
    return { kind: 'graduated', field, method, ramp, breaks, colors };
  }
  if (new Set(numbers).size < 2) return null;

  const min = Math.min(...numbers);
  const max = Math.max(...numbers);
  let breaks: number[];
  if (method === 'quantile') {
    const sorted = [...numbers].sort((a, b) => a - b);
    const bounds = Array.from({ length: classes }, (_, i) =>
      sorted[Math.floor((i * sorted.length) / classes)],
    );
    // repeated values can collapse quantile bounds into the same number
    breaks = [...new Set(bounds)];
  } else {
    const width = (max - min) / classes;
    breaks = Array.from({ length: classes }, (_, i) => min + i * width);
  }
  return graduatedFromBreaks(field, method, ramp, breaks);
}

export function graduatedFromBreaks(
  field: string,
  method: BreakMethod,
  ramp: ColorRamp,
  breaks: number[],
): GraduatedSymbology {
  // generateLegend gives one colour per class at even steps of the ramp, its values are not the breaks
  const colors = generateLegend(ramp, 0, 1, breaks.length).map((entry) => entry.color);
  return { kind: 'graduated', field, method, ramp, breaks, colors };
}

export function defaultGraduated(layer: AgentLayer, field: string): GraduatedSymbology | null {
  const numbers = numericValues(completeFeatures(layer), field);
  const hasBothSigns = numbers.some((value) => value < 0) && numbers.some((value) => value > 0);
  return hasBothSigns || field === HOT_SPOT_FIELD
    ? buildGraduated(layer, field, 'zero-centred', GRADUATED_CLASSES, 'burd')
    : buildGraduated(layer, field);
}

/**
 * An expression renderer over the layer, or null when the expression is
 * malformed or gives every feature the same value, which has nothing to shade.
 * `parseExpression` gives the reason a malformed one was refused.
 */
export function buildExpression(
  layer: AgentLayer,
  expression: string,
  ramp: ColorRamp = GRADUATED_RAMP,
  sizes?: [number, number],
): ExpressionSymbology | null {
  const { node } = parseExpression(expression);
  if (!node) return null;
  const values = completeFeatures(layer)
    .features.map((feature) => evaluateExpression(node, feature.properties))
    .filter(isNumber);
  if (new Set(values).size < 2) return null;
  const domain: [number, number] = [Math.min(...values), Math.max(...values)];
  return { kind: 'expression', expression, ramp, domain, ...(sizes ? { sizes } : {}) };
}

export function buildCategorized(layer: AgentLayer, field: string): CategorizedSymbology | null {
  const values = distinctValues(completeFeatures(layer), field);
  if (values.length < 2) return null;
  return {
    kind: 'categorized',
    field,
    categories: values.map((value, i) => ({
      value,
      color: CATEGORY_PALETTE[i % CATEGORY_PALETTE.length],
    })),
  };
}

export function columnSymbology(
  layer: AgentLayer,
  field: string,
): { symbology: Symbology } | { refusal: string } {
  const geojson = completeFeatures(layer);
  const columns = propertyKeys({ id: layer.id, name: layer.name, geojson });
  if (!columns.includes(field)) {
    return { refusal: `${layer.name} has no column ${field}. It carries: ${columns.join(', ')}` };
  }
  if (field === LOCAL_MORAN_SYMBOLOGY.field) return { symbology: LOCAL_MORAN_SYMBOLOGY };
  const symbology = defaultGraduated(layer, field) ?? buildCategorized(layer, field);
  if (symbology) return { symbology };
  const [only] = distinctValues(geojson, field);
  if (only === undefined) {
    return { refusal: `${field} holds no text or number values in ${layer.name} to shade by` };
  }
  return {
    refusal: `${field} is ${only} on every feature of ${layer.name}, and shading needs at least two values`,
  };
}

// null keeps what the layer draws
type FeatureStyler = (feature: GeoJSON.Feature) => ClassSymbol | null;

function expressionStyler(sym: ExpressionSymbology): FeatureStyler {
  const { node } = parseExpression(sym.expression);
  if (!node) return () => null;
  return (feature) => {
    const value = evaluateExpression(node, feature.properties);
    if (value === null) return null;
    const position = domainPosition(value, sym.domain);
    return {
      color: rampColor(sym.ramp, position),
      ...(sym.sizes ? { radius: spanAt(sym.sizes, position) } : {}),
    };
  };
}

/**
 * The symbology's style for one feature. Built once per layer, because an
 * expression renderer parses its expression here rather than per feature.
 */
export function featureStyler(sym: Symbology): FeatureStyler {
  switch (sym.kind) {
    case 'expression':
      return expressionStyler(sym);
    case 'categorized': {
      // a unique-id column has one category per feature
      const symbols = new Map(sym.categories.map((category) => [category.value, category]));
      return (feature) => symbols.get(feature.properties?.[sym.field]) ?? null;
    }
    case 'graduated':
      return (feature) => {
        const value = feature.properties?.[sym.field];
        if (!isNumber(value)) return null;
        const index = classOf(value, sym.breaks);
        return { color: sym.colors[index], ...sym.classSizes?.[index] };
      };
    case 'rules':
      return (feature) => sym.rules.find((rule) => matchesCondition(feature.properties, rule)) ?? null;
  }
}

function classSizes(sym: Symbology): SymbolSize[] {
  switch (sym.kind) {
    case 'expression':
      return sym.sizes ? [{ radius: sym.sizes[0] }] : [];
    case 'categorized':
      return sym.categories;
    case 'graduated':
      return sym.classSizes ?? [];
    case 'rules':
      return sym.rules;
  }
}

export const withLayerSize = <T extends ClassSymbol>(symbol: T, { style }: AgentLayer): T => ({
  ...symbol,
  radius: symbol.radius ?? style?.radius,
  lineWidth: symbol.lineWidth ?? style?.lineWidth,
});

export function hasSizeSet(layer: AgentLayer, dimension: keyof SymbolSize): boolean {
  if (layer.style?.[dimension] !== undefined) return true;
  if (!layer.symbology) return false;
  return classSizes(layer.symbology).some((size) => size[dimension] !== undefined);
}

function styledFeatures(geojson: GeoJSON.FeatureCollection, sym: Symbology): GeoJSON.FeatureCollection {
  const styler = featureStyler(sym);
  const features = geojson.features.map((feature) => {
    const symbol = styler(feature);
    if (!symbol) return feature;
    const baked: Record<string, string | number> = {};
    const colorKeys = STYLE_KEYS[feature.geometry?.type] ?? [];
    for (const key of colorKeys) baked[key] = symbol.color;
    if (symbol.radius !== undefined && colorKeys.includes('marker-color')) {
      baked[MARKER_RADIUS_KEY] = symbol.radius;
    }
    if (symbol.lineWidth !== undefined && GEOMETRY_KINDS[feature.geometry?.type] !== 'point') {
      baked[STROKE_WIDTH_KEY] = symbol.lineWidth;
    }
    return { ...feature, properties: { ...feature.properties, ...baked } };
  });
  return { ...geojson, features };
}

export function withDrawnFeatures(layer: AgentLayer): AgentLayer {
  const complete = completeFeatures(layer);
  if (!layer.symbology && !layer.filter) {
    return { ...layer, geojson: complete, sourceGeojson: undefined };
  }
  const shown = shownFeatures(layer);
  return {
    ...layer,
    sourceGeojson: complete,
    geojson: layer.symbology ? styledFeatures(shown, layer.symbology) : shown,
  };
}

export function applySymbology(layer: AgentLayer, symbology: Symbology): AgentLayer {
  return withDrawnFeatures({ ...layer, symbology });
}

/** Put the layer back to its single colour. */
export function clearSymbology(layer: AgentLayer): AgentLayer {
  return withDrawnFeatures({ ...layer, symbology: undefined });
}

export function withoutSimplestyle(
  geojson: GeoJSON.FeatureCollection,
): GeoJSON.FeatureCollection {
  return {
    ...geojson,
    features: geojson.features.map((feature) => ({
      ...feature,
      properties: Object.fromEntries(
        Object.entries(feature.properties ?? {}).filter(([key]) => !SIMPLESTYLE_KEYS.includes(key)),
      ),
    })),
  };
}

export function withoutDrawnFeatures(layer: AgentLayer): AgentLayer {
  if (!layer.sourceGeojson) return layer;
  const { sourceGeojson, ...rest } = layer;
  return { ...rest, geojson: sourceGeojson };
}

/** A number short enough for a label. */
export const shortNumber = (v: number) => String(Number(v.toPrecision(3)));

/** The ramp cut into classes, for a legend or a format that writes classes only. */
export interface ExpressionClass {
  /** The values this class covers, low to high. */
  bounds: [number, number];
  color: string;
  /** Point radius in pixels, where the symbology sizes points. */
  radius?: number;
}

const stopPositions = () =>
  Array.from({ length: EXPRESSION_STOPS }, (_, index) => index / (EXPRESSION_STOPS - 1));

/**
 * An expression renderer's continuous ramp cut into classes. A feature draws in
 * the colour its own value samples, so these are an approximation, and every
 * format that writes them says so.
 */
export function expressionClasses(sym: ExpressionSymbology): ExpressionClass[] {
  const width = (sym.domain[1] - sym.domain[0]) / EXPRESSION_STOPS;
  return stopPositions().map((position, index) => ({
    bounds: [sym.domain[0] + index * width, sym.domain[0] + (index + 1) * width],
    color: rampColor(sym.ramp, position),
    ...(sym.sizes ? { radius: spanAt(sym.sizes, position) } : {}),
  }));
}

export interface LegendEntry extends ClassSymbol {
  label: string;
}

/** One swatch per class, for the legend. */
export function legendEntries(sym: Symbology): LegendEntry[] {
  switch (sym.kind) {
    case 'graduated':
      return sym.breaks.map((lower, i) => {
        const upper = sym.breaks[i + 1];
        const range =
          upper === undefined
            ? `${shortNumber(lower)}+`
            : `${shortNumber(lower)} to ${shortNumber(upper)}`;
        return { color: sym.colors[i], label: range, ...sym.classSizes?.[i] };
      });
    case 'categorized':
      return sym.categories.map(({ value, ...symbol }) => ({ ...symbol, label: String(value) }));
    case 'rules':
      return sym.rules.map(({ field, op, value, ...symbol }) => ({
        ...symbol,
        label: `${field} ${op} ${value}`,
      }));
    case 'expression':
      return stopPositions().map((position) => ({
        color: rampColor(sym.ramp, position),
        label: shortNumber(spanAt(sym.domain, position)),
        ...(sym.sizes ? { radius: spanAt(sym.sizes, position) } : {}),
      }));
  }
}

/**
 * What a symbology classifies by, for labelling: a column name, an expression,
 * or nothing at all where rules read several columns.
 */
export function symbologyField(sym: Symbology): string | null {
  switch (sym.kind) {
    case 'rules':
      return null;
    case 'expression':
      return sym.expression;
    default:
      return sym.field;
  }
}

/**
 * A project file saved before symbology existed carries the old choropleth
 * shape; its baked features and sourceGeojson are already right, so only the
 * metadata needs converting.
 */
export function migrateLegacyChoropleth(layer: AgentLayer): AgentLayer {
  const { choropleth, ...rest } = layer as AgentLayer & {
    choropleth?: { field: string; breaks: number[]; colors: string[] };
  };
  if (!choropleth || layer.symbology) return layer;
  return {
    ...rest,
    symbology: {
      kind: 'graduated',
      field: choropleth.field,
      method: 'equal',
      ramp: GRADUATED_RAMP,
      breaks: choropleth.breaks,
      colors: choropleth.colors,
    },
  };
}
