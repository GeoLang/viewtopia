import type { ElementProperty } from '../features/elements/elementService';
import { csvOf } from './elementGroups';
import type { ElementShape, IfcElement } from './ifcElements';

export interface PropertyChange {
  key: string;
  older: string | null;
  newer: string | null;
}

export type ElementChange =
  | { kind: 'added'; newer: IfcElement }
  | { kind: 'removed'; older: IfcElement }
  | {
      kind: 'changed';
      newer: IfcElement;
      older: IfcElement;
      geometry: 'same' | 'moved' | 'reshaped';
      properties: PropertyChange[];
    };

export interface ModelComparison {
  changes: ElementChange[];
  unchangedCount: number;
  matchedByShapeCount: number;
}

const SAME_LENGTH_METRES = 0.001;
const SAME_FRACTION = 0.001;
const SMALLEST_COMPARED_MEASURE = 0.001;
const SAME_PROPERTY_FRACTION = 1e-6;

function nearlyEqual(first: number, second: number, fraction: number, smallest: number): boolean {
  return Math.abs(first - second) <= Math.max(smallest, fraction * Math.max(Math.abs(first), Math.abs(second)));
}

function samePlace(first: ElementShape, second: ElementShape): boolean {
  return [0, 1, 2].every(
    (axis) =>
      Math.abs(first.minimum[axis] - second.minimum[axis]) <= SAME_LENGTH_METRES &&
      Math.abs(first.maximum[axis] - second.maximum[axis]) <= SAME_LENGTH_METRES,
  );
}

function sameForm(first: ElementShape, second: ElementShape): boolean {
  const size = ({ minimum, maximum }: ElementShape, axis: number) => maximum[axis] - minimum[axis];
  return (
    [0, 1, 2].every((axis) => Math.abs(size(first, axis) - size(second, axis)) <= 2 * SAME_LENGTH_METRES) &&
    nearlyEqual(first.area, second.area, SAME_FRACTION, SMALLEST_COMPARED_MEASURE) &&
    nearlyEqual(first.volume, second.volume, SAME_FRACTION, SMALLEST_COMPARED_MEASURE)
  );
}

function geometryChange(older: IfcElement, newer: IfcElement): 'same' | 'moved' | 'reshaped' {
  if (!older.shape && !newer.shape) return 'same';
  if (!older.shape || !newer.shape || !sameForm(older.shape, newer.shape)) return 'reshaped';
  return samePlace(older.shape, newer.shape) ? 'same' : 'moved';
}

function sameProperty(first: ElementProperty | undefined, second: ElementProperty | undefined): boolean {
  if (!first || !second) return first === second;
  if (typeof first.value === 'number' && typeof second.value === 'number') {
    return first.units === second.units && nearlyEqual(first.value, second.value, SAME_PROPERTY_FRACTION, 0);
  }
  return first.displayValue === second.displayValue;
}

function propertyChanges(older: IfcElement, newer: IfcElement): PropertyChange[] {
  const attributes = [
    { key: 'Class', older: older.ifcClass, newer: newer.ifcClass },
    { key: 'Name', older: older.label ?? null, newer: newer.label ?? null },
    { key: 'Storey', older: older.storey ?? null, newer: newer.storey ?? null },
  ].filter((attribute) => attribute.older !== attribute.newer);
  const keys = new Set([...Object.keys(older.properties), ...Object.keys(newer.properties)]);
  const properties = [...keys].sort().flatMap((key): PropertyChange[] => {
    const before: ElementProperty | undefined = older.properties[key];
    const after: ElementProperty | undefined = newer.properties[key];
    if (sameProperty(before, after)) return [];
    return [{ key, older: before?.displayValue ?? null, newer: after?.displayValue ?? null }];
  });
  return [...attributes, ...properties];
}

const CELL_METRES = 0.01;

function cellKey(ifcClass: string, cell: number[]): string {
  return `${ifcClass} ${cell.join(' ')}`;
}

function cellOf({ minimum }: ElementShape): number[] {
  return minimum.map((coordinate) => Math.floor(coordinate / CELL_METRES));
}

const NEIGHBOUR_STEPS = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z) => [x, y, z])));

function matchByShape(older: IfcElement[], newer: IfcElement[]): Map<IfcElement, IfcElement> {
  const olderByCell = new Map<string, IfcElement[]>();
  for (const element of older) {
    if (!element.shape) continue;
    const key = cellKey(element.ifcClass, cellOf(element.shape));
    const inCell = olderByCell.get(key);
    if (inCell) inCell.push(element);
    else olderByCell.set(key, [element]);
  }
  const taken = new Set<IfcElement>();
  const olderOf = new Map<IfcElement, IfcElement>();
  for (const element of newer) {
    const { shape } = element;
    if (!shape) continue;
    const cell = cellOf(shape);
    const candidates = NEIGHBOUR_STEPS.flatMap(
      (step) => olderByCell.get(cellKey(element.ifcClass, cell.map((index, axis) => index + step[axis]))) ?? [],
    ).filter(
      (candidate) =>
        !taken.has(candidate) && candidate.shape && sameForm(candidate.shape, shape) && samePlace(candidate.shape, shape),
    );
    const match = candidates.find((candidate) => candidate.label === element.label) ?? candidates.at(0);
    if (!match) continue;
    taken.add(match);
    olderOf.set(element, match);
  }
  return olderOf;
}

export function changesCsv(changes: ElementChange[]): string {
  const rows = changes.flatMap((change) => {
    const element = change.kind === 'removed' ? change.older : change.newer;
    const start = [element.id, element.ifcClass, element.label ?? '', element.storey ?? ''];
    if (change.kind !== 'changed') return [[...start, change.kind, '', '', '']];
    const geometry = change.geometry === 'same' ? [] : [[...start, change.geometry, '', '', '']];
    return [
      ...geometry,
      ...change.properties.map(({ key, older, newer }) => [...start, 'property', key, older ?? '', newer ?? '']),
    ];
  });
  return csvOf([['GlobalId', 'Class', 'Name', 'Storey', 'Change', 'Property', 'Older', 'Newer'], ...rows]);
}

export function compareModels(older: IfcElement[], newer: IfcElement[]): ModelComparison {
  const olderById = new Map(older.map((element) => [element.id, element]));
  const newerIds = new Set(newer.map((element) => element.id));
  const olderOf = new Map<IfcElement, IfcElement>();
  for (const element of newer) {
    const sameId = olderById.get(element.id);
    if (sameId) olderOf.set(element, sameId);
  }
  const matchedByShape = matchByShape(
    older.filter((element) => !newerIds.has(element.id)),
    newer.filter((element) => !olderOf.has(element)),
  );
  for (const [element, match] of matchedByShape) olderOf.set(element, match);

  const changes: ElementChange[] = [];
  let unchangedCount = 0;
  for (const element of newer) {
    const match = olderOf.get(element);
    if (!match) {
      changes.push({ kind: 'added', newer: element });
      continue;
    }
    const geometry = geometryChange(match, element);
    const properties = propertyChanges(match, element);
    if (geometry === 'same' && properties.length === 0) unchangedCount += 1;
    else changes.push({ kind: 'changed', newer: element, older: match, geometry, properties });
  }
  const matched = new Set(olderOf.values());
  for (const element of older) {
    if (!matched.has(element)) changes.push({ kind: 'removed', older: element });
  }
  return { changes, unchangedCount, matchedByShapeCount: matchedByShape.size };
}
