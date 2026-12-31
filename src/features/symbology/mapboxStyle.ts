/**
 * Mapbox GL style JSON as an exchange format for symbology: the class colours
 * become a data-driven paint expression, and an imported style's match, step,
 * case or interpolate expression comes back as the matching renderer. A style
 * says nothing about a break method, and nothing it drops is silent: it arrives
 * in `unsupported` the way an SLD conversion reports its own.
 *
 * This is the one exchange that carries an expression renderer whole: the
 * arithmetic nests inside an interpolate, and the ramp is read back off the
 * stop colours.
 */
import type { ColorRamp } from '../../raster/types';
import { DEFAULT_LAYER_COLOR, layerStyle, type AgentLayer } from '../../store/agentLayers';
import {
  formatExpression,
  parseExpression,
  type BinaryOperator,
  type ExpressionNode,
} from './expression';
import { unsupportedNote, type UnsupportedConstruct } from './sldConversion';
import {
  EXPRESSION_STOPS,
  RULE_OPS,
  geometryKinds,
  hasSizeSet,
  rampColor,
  rampOfSamples,
  spanAt,
  type BreakMethod,
  type Category,
  type ClassSymbol,
  type ExpressionSymbology,
  type GeometryKind,
  type RuleOp,
  type SymbolSize,
  type Symbology,
  type SymbologyRule,
} from './symbology';

const STYLE_SPEC_VERSION = 8;
const PLACEHOLDER_SOURCE = 'symbology-source';
const PLACEHOLDER_DATA_URL = 'https://example.com/replace-with-your-data.geojson';

/** What a style states nowhere, so an imported graduated renderer assumes it. */
const ASSUMED_BREAK_METHOD: BreakMethod = 'equal';
export const ASSUMED_RAMP: ColorRamp = 'viridis';

const LAYER_BY_KIND: Record<GeometryKind, { type: string; colorKey: string }> = {
  point: { type: 'circle', colorKey: 'circle-color' },
  line: { type: 'line', colorKey: 'line-color' },
  polygon: { type: 'fill', colorKey: 'fill-color' },
};

const COLOR_PAINT_KEYS = ['fill-color', 'line-color', 'circle-color'];
const RADIUS_PAINT_KEY = 'circle-radius';
const WIDTH_PAINT_KEY = 'line-width';

const BINARY_OPERATORS: BinaryOperator[] = ['+', '-', '*', '/'];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isRuleOp = (value: unknown): value is RuleOp => RULE_OPS.some((op) => op === value);

/** A rule value is text in the editor; a style reads a number as a number. */
function literal(value: string): string | number {
  const asNumber = Number(value);
  return value.trim() !== '' && Number.isFinite(asNumber) ? asNumber : value;
}

function toMapboxExpression(node: ExpressionNode): unknown {
  switch (node.kind) {
    case 'number':
      return node.value;
    case 'field':
      return ['get', node.name];
    case 'binary':
      return [node.operator, toMapboxExpression(node.left), toMapboxExpression(node.right)];
  }
}

const stopPositions = () =>
  Array.from({ length: EXPRESSION_STOPS }, (_, index) => index / (EXPRESSION_STOPS - 1));

/**
 * The ramp or the size span as an interpolate over the expression. Null when
 * the expression is malformed, which only a hand-edited project file holds.
 */
function interpolated(sym: ExpressionSymbology, at: (position: number) => unknown): unknown[] | null {
  const { node } = parseExpression(sym.expression);
  if (!node) return null;
  const [low, high] = sym.domain;
  const stops = stopPositions().flatMap((position) => [low + position * (high - low), at(position)]);
  return ['interpolate', ['linear'], toMapboxExpression(node), ...stops];
}

function classPaint<T extends string | number>(
  sym: Exclude<Symbology, ExpressionSymbology>,
  paintOf: (symbol: ClassSymbol) => T,
  fallback: T,
): unknown {
  switch (sym.kind) {
    case 'categorized':
      return [
        'match',
        ['get', sym.field],
        ...sym.categories.flatMap((category) => [category.value, paintOf(category)]),
        fallback,
      ];
    case 'graduated':
      return [
        'step',
        ['get', sym.field],
        fallback,
        ...sym.breaks.flatMap((lower, index) => [
          lower,
          paintOf({ color: sym.colors[index], ...sym.classSizes?.[index] }),
        ]),
      ];
    case 'rules':
      return [
        'case',
        ...sym.rules.flatMap((rule) => [
          [rule.op, ['get', rule.field], literal(rule.value)],
          paintOf(rule),
        ]),
        fallback,
      ];
  }
}

function sizePaint(layer: AgentLayer, sym: Symbology, dimension: keyof SymbolSize): Record<string, unknown> {
  if (!hasSizeSet(layer, dimension)) return {};
  const key = dimension === 'radius' ? RADIUS_PAINT_KEY : WIDTH_PAINT_KEY;
  const fallback = layerStyle(layer)[dimension];
  if (sym.kind !== 'expression') {
    return { [key]: classPaint(sym, (symbol) => symbol[dimension] ?? fallback, fallback) };
  }
  const { sizes } = sym;
  const isSpan = dimension === 'radius' && sizes;
  return { [key]: (isSpan && interpolated(sym, (position) => spanAt(sizes, position))) || fallback };
}

/** The layer's symbology as a style document, or null when it has none. */
export function symbologyToMapboxStyle(layer: AgentLayer): string | null {
  const sym = layer.symbology;
  if (!sym) return null;
  const layerColor = layer.color ?? DEFAULT_LAYER_COLOR;
  const color =
    sym.kind === 'expression'
      ? (interpolated(sym, (position) => rampColor(sym.ramp, position)) ?? layerColor)
      : classPaint(sym, (symbol) => symbol.color, layerColor);
  const width = sizePaint(layer, sym, 'lineWidth');
  const sizes: Record<GeometryKind, Record<string, unknown>> = {
    point: sizePaint(layer, sym, 'radius'),
    line: width,
    polygon: {},
  };
  const kinds = geometryKinds(layer.sourceGeojson ?? layer.geojson);
  const layers = kinds.map((kind) => {
    const spec = LAYER_BY_KIND[kind];
    return {
      id: `${layer.id}-${spec.type}`,
      type: spec.type,
      source: PLACEHOLDER_SOURCE,
      paint: { [spec.colorKey]: color, ...sizes[kind] },
    };
  });
  if (kinds.includes('polygon') && !kinds.includes('line') && Object.keys(width).length > 0) {
    layers.push({
      id: `${layer.id}-outline`,
      type: 'line',
      source: PLACEHOLDER_SOURCE,
      paint: { 'line-color': layerColor, ...width },
    });
  }

  return `${JSON.stringify(
    {
      version: STYLE_SPEC_VERSION,
      name: layer.name,
      sources: {
        [PLACEHOLDER_SOURCE]: { type: 'geojson', data: PLACEHOLDER_DATA_URL },
      },
      layers,
    },
    null,
    2,
  )}\n`;
}

export interface MapboxStyleConversion {
  /** The style layer the symbology came from, for labelling. */
  layer: string;
  symbology: Symbology;
  unsupported: UnsupportedConstruct[];
}

interface Converted {
  symbology: Symbology;
  unsupported: UnsupportedConstruct[];
}

type SizeAt = (index: number) => SymbolSize;

/** The property an expression reads, when that is all it does. */
function propertyName(expression: unknown): string | null {
  if (!Array.isArray(expression) || expression[0] !== 'get') return null;
  return typeof expression[1] === 'string' ? expression[1] : null;
}

/** The trailing colour a match or case falls back to, where it has one. */
function takeFallback(body: unknown[]): unknown {
  return body.length % 2 === 1 ? body.pop() : undefined;
}

function fromMatch(expression: unknown[], sizeAt: SizeAt): Converted | null {
  const field = propertyName(expression[1]);
  if (!field) return null;
  const body = expression.slice(2);
  const fallback = takeFallback(body);

  const categories: Category[] = [];
  for (let index = 0; index + 1 < body.length; index += 2) {
    const color = body[index + 1];
    if (typeof color !== 'string') return null;
    const label = body[index];
    const labels: unknown[] = Array.isArray(label) ? label : [label];
    for (const value of labels) {
      if (typeof value !== 'string' && !isFiniteNumber(value)) return null;
      categories.push({ value, color, ...sizeAt(index + 3) });
    }
  }
  if (!categories.length) return null;

  const unsupported =
    typeof fallback === 'string'
      ? [
          unsupportedNote(
            'match',
            `the fallback colour ${fallback} is dropped: a feature no category matches keeps the layer colour`,
          ),
        ]
      : [];
  return { symbology: { kind: 'categorized', field, categories }, unsupported };
}

function fromStep(expression: unknown[], sizeAt: SizeAt): Converted | null {
  const field = propertyName(expression[1]);
  if (!field) return null;
  const base = expression[2];
  const body = expression.slice(3);
  if (!body.length || body.length % 2 !== 0) return null;

  const breaks: number[] = [];
  const colors: string[] = [];
  const classSizes: SymbolSize[] = [];
  for (let index = 0; index < body.length; index += 2) {
    const lower = body[index];
    const color = body[index + 1];
    if (!isFiniteNumber(lower) || typeof color !== 'string') return null;
    breaks.push(lower);
    colors.push(color);
    classSizes.push(sizeAt(index + 4));
  }

  const unsupported = [
    unsupportedNote(
      'step',
      `a style states no break method or colour ramp, so method ${ASSUMED_BREAK_METHOD} and ramp ${ASSUMED_RAMP} are placeholders; the listed colours are what render`,
    ),
  ];
  if (typeof base === 'string') {
    unsupported.push(
      unsupportedNote(
        'step',
        `the colour ${base} below ${breaks[0]} is dropped: a feature under the first break takes the first class colour`,
      ),
    );
  }
  return {
    symbology: {
      kind: 'graduated',
      field,
      method: ASSUMED_BREAK_METHOD,
      ramp: ASSUMED_RAMP,
      breaks,
      colors,
      ...(classSizes.some((size) => Object.keys(size).length > 0) ? { classSizes } : {}),
    },
    unsupported,
  };
}

function caseRule(condition: unknown, color: unknown): SymbologyRule | null {
  if (typeof color !== 'string') return null;
  if (!Array.isArray(condition) || condition.length !== 3) return null;
  const [op, target, value] = condition;
  if (!isRuleOp(op)) return null;
  const field = propertyName(target);
  if (!field) return null;
  if (typeof value !== 'string' && !isFiniteNumber(value)) return null;
  return { field, op, value: String(value), color };
}

/** What a condition this shape cannot carry calls itself, for the report. */
function conditionName(condition: unknown): string {
  if (Array.isArray(condition) && typeof condition[0] === 'string') return condition[0];
  return 'case';
}

function fromCase(expression: unknown[], sizeAt: SizeAt): Converted | null {
  const body = expression.slice(1);
  const fallback = takeFallback(body);

  const rules: SymbologyRule[] = [];
  const unsupported: UnsupportedConstruct[] = [];
  for (let index = 0; index + 1 < body.length; index += 2) {
    const rule = caseRule(body[index], body[index + 1]);
    if (rule) {
      rules.push({ ...rule, ...sizeAt(index + 2) });
      continue;
    }
    unsupported.push(
      unsupportedNote(
        conditionName(body[index]),
        'rule dropped: a symbology rule tests one property against one literal',
        index / 2,
      ),
    );
  }
  if (!rules.length) return null;

  if (typeof fallback === 'string') {
    unsupported.push(
      unsupportedNote(
        'case',
        `the fallback colour ${fallback} is dropped: a feature no rule matches keeps the layer colour`,
      ),
    );
  }
  return { symbology: { kind: 'rules', rules }, unsupported };
}

/** A style expression back as one of ours, where every part of it is arithmetic. */
function fromMapboxExpression(value: unknown): ExpressionNode | null {
  if (isFiniteNumber(value)) return { kind: 'number', value };
  const field = propertyName(value);
  if (field) return { kind: 'field', name: field };
  if (!Array.isArray(value) || value.length !== 3) return null;
  const operator = BINARY_OPERATORS.find((known) => known === value[0]);
  if (!operator) return null;
  const left = fromMapboxExpression(value[1]);
  const right = fromMapboxExpression(value[2]);
  return left && right ? { kind: 'binary', operator, left, right } : null;
}

/** An interpolate's stop inputs and outputs, where they are evenly spaced. */
function interpolateStops(body: unknown[]): { inputs: number[]; outputs: unknown[] } | null {
  if (body.length < 4 || body.length % 2 !== 0) return null;
  const inputs: number[] = [];
  const outputs: unknown[] = [];
  for (let index = 0; index < body.length; index += 2) {
    const input = body[index];
    if (!isFiniteNumber(input)) return null;
    inputs.push(input);
    outputs.push(body[index + 1]);
  }
  return inputs[inputs.length - 1] > inputs[0] ? { inputs, outputs } : null;
}

function fromInterpolate(expression: unknown[]): Converted | null {
  const interpolation = expression[1];
  if (!Array.isArray(interpolation) || interpolation[0] !== 'linear') return null;
  const node = fromMapboxExpression(expression[2]);
  if (!node) return null;
  const stops = interpolateStops(expression.slice(3));
  if (!stops) return null;

  const ramp = rampOfSamples(stops.outputs.filter((color) => typeof color === 'string'));
  const domain: [number, number] = [stops.inputs[0], stops.inputs[stops.inputs.length - 1]];
  const unsupported = ramp
    ? []
    : [
        unsupportedNote(
          'interpolate',
          `those stop colours are no ramp this viewer holds, so ramp ${ASSUMED_RAMP} stands in and the layer draws in that instead`,
        ),
      ];
  return {
    symbology: { kind: 'expression', expression: formatExpression(node), ramp: ramp ?? ASSUMED_RAMP, domain },
    unsupported,
  };
}

/**
 * A size anywhere in the style. The sizes ride on the point or line layer,
 * which is not the layer the colour came from when the style holds both.
 */
function paintValue(layers: unknown[], key: string): unknown {
  for (const styleLayer of layers) {
    if (!isRecord(styleLayer) || !isRecord(styleLayer.paint)) continue;
    const value = styleLayer.paint[key];
    if (value !== undefined) return value;
  }
  return undefined;
}

/** The same renderer sizing its points too, where a circle-radius says so. */
function withSizes(sym: ExpressionSymbology, radius: unknown): ExpressionSymbology {
  if (!Array.isArray(radius) || radius[0] !== 'interpolate') return sym;
  const node = fromMapboxExpression(radius[2]);
  if (!node || formatExpression(node) !== sym.expression) return sym;
  const stops = interpolateStops(radius.slice(3));
  const low = stops?.outputs[0];
  const high = stops?.outputs[stops.outputs.length - 1];
  if (!isFiniteNumber(low) || !isFiniteNumber(high)) return sym;
  return { ...sym, sizes: [low, high] };
}

function sizesBeside(color: unknown[], layers: unknown[]): SizeAt {
  const firstOutput = { match: 3, step: 2, case: 2 }[String(color[0])] ?? 0;
  // the last value of a match or case is its fallback
  const classesOf = (paint: unknown[]) =>
    JSON.stringify(paint.slice(0, -1).filter((_, index) => index < firstOutput || (index - firstOutput) % 2 !== 0));
  const sizesIn = (key: string): unknown[] => {
    const paint = paintValue(layers, key);
    const hasSameClasses = Array.isArray(paint) && paint.length === color.length && classesOf(paint) === classesOf(color);
    return hasSameClasses ? paint : [];
  };
  const [radii, widths] = [sizesIn(RADIUS_PAINT_KEY), sizesIn(WIDTH_PAINT_KEY)];
  return (index) => {
    const [radius, lineWidth] = [radii[index], widths[index]];
    return {
      ...(isFiniteNumber(radius) ? { radius } : {}),
      ...(isFiniteNumber(lineWidth) ? { lineWidth } : {}),
    };
  };
}

function fromPaintColor(value: unknown, layers: unknown[]): Converted | null {
  if (!Array.isArray(value)) return null;
  const sizeAt = sizesBeside(value, layers);
  switch (value[0]) {
    case 'match':
      return fromMatch(value, sizeAt);
    case 'step':
      return fromStep(value, sizeAt);
    case 'case':
      return fromCase(value, sizeAt);
    case 'interpolate':
      return fromInterpolate(value);
    default:
      return null;
  }
}

function parseStyle(text: string): Record<string, unknown> {
  let style: unknown;
  try {
    style = JSON.parse(text);
  } catch {
    throw new Error('That file is not a Mapbox style: it does not hold valid JSON.');
  }
  if (!isRecord(style)) throw new Error('That file is not a Mapbox style: it holds no style object.');
  return style;
}

/**
 * The first layer in a style whose colour classifies features, as symbology.
 * Throws when the style holds nothing this viewer can classify by.
 */
export function mapboxStyleToSymbology(text: string): MapboxStyleConversion {
  const style = parseStyle(text);
  const layers = Array.isArray(style.layers) ? style.layers : [];
  if (!layers.length) throw new Error('That style has no layers.');

  for (const styleLayer of layers) {
    if (!isRecord(styleLayer) || !isRecord(styleLayer.paint)) continue;
    for (const key of COLOR_PAINT_KEYS) {
      const converted = fromPaintColor(styleLayer.paint[key], layers);
      if (!converted) continue;
      const id = typeof styleLayer.id === 'string' ? styleLayer.id : key;
      const unsupported = [...converted.unsupported];
      if (layers.length > 1) {
        unsupported.unshift(
          unsupportedNote('layers', `the style holds ${layers.length} layers and only ${id} converted`),
        );
      }
      const symbology =
        converted.symbology.kind === 'expression'
          ? withSizes(converted.symbology, paintValue(layers, RADIUS_PAINT_KEY))
          : converted.symbology;
      return { layer: id, symbology, unsupported };
    }
  }

  throw new Error(
    'No layer in that style colours features by a match, step, case or interpolate expression, so there is nothing to convert.',
  );
}
