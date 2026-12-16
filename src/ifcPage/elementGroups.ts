import { CATEGORY_PALETTE } from '../features/symbology/symbology';
import { isRoom, type IfcElement } from './ifcElements';

export const CLASS_KEY = 'Class';
export const STOREY_KEY = 'Storey';

const NO_VALUE = 'No value';
const OTHER_VALUES_COLOR = '#6b7280';
const NO_VALUE_COLOR = '#f1f3f5';

export interface ElementGroup {
  value: string;
  color: string;
  elements: IfcElement[];
  sum: number | null;
}

export function modelElements(elements: Iterable<IfcElement>): IfcElement[] {
  return [...elements].filter((element) => element.treeKind === 'element');
}

export function propertyKeys(elements: IfcElement[]): string[] {
  const keys = new Set<string>();
  for (const element of elements) {
    for (const key of Object.keys(element.properties)) keys.add(key);
  }
  return [...keys].sort();
}

export function numericPropertyKeys(elements: IfcElement[]): string[] {
  return propertyKeys(elements).filter((key) =>
    elements.some((element) => typeof element.properties[key]?.value === 'number'),
  );
}

export function unitsOf(elements: IfcElement[], key: string): string | null {
  const units = new Set(elements.flatMap((element) => element.properties[key]?.units ?? []));
  return units.size === 1 ? [...units][0] : null;
}

function groupValue(element: IfcElement, key: string): string {
  if (key === CLASS_KEY) return element.ifcClass;
  if (key === STOREY_KEY) return element.storey ?? NO_VALUE;
  return element.properties[key]?.displayValue || NO_VALUE;
}

function sumOf(elements: IfcElement[], key: string): number {
  return elements.reduce((sum, element) => {
    const value = element.properties[key]?.value;
    return typeof value === 'number' ? sum + value : sum;
  }, 0);
}

export function groupElementsBy(
  elements: IfcElement[],
  { groupBy, sumKey }: { groupBy: string; sumKey: string | null },
): ElementGroup[] {
  const byValue = new Map<string, IfcElement[]>();
  for (const element of elements) {
    const value = groupValue(element, groupBy);
    const group = byValue.get(value);
    if (group) group.push(element);
    else byValue.set(value, [element]);
  }
  const noValue = byValue.get(NO_VALUE);
  byValue.delete(NO_VALUE);
  const largestFirst = [...byValue].sort(([, first], [, second]) => second.length - first.length);
  const groups = largestFirst.map(([value, members], index) => ({
    value,
    color: CATEGORY_PALETTE[index] ?? OTHER_VALUES_COLOR,
    elements: members,
    sum: sumKey === null ? null : sumOf(members, sumKey),
  }));
  if (!noValue) return groups;
  return [
    ...groups,
    {
      value: NO_VALUE,
      color: NO_VALUE_COLOR,
      elements: noValue,
      sum: sumKey === null ? null : sumOf(noValue, sumKey),
    },
  ];
}

export function colorsOf(groups: ElementGroup[]): Map<string, string> {
  return new Map(
    groups.flatMap(({ color, elements }) =>
      elements.filter((element) => !isRoom(element)).map((element): [string, string] => [element.id, color]),
    ),
  );
}

export const SEE_THROUGH = 'rgba(255, 255, 255, 0.12)';

export function highlightColors(
  elements: IfcElement[],
  highlighted: IfcElement[],
  color: string,
): Map<string, string> {
  return new Map([
    ...elements.map((element): [string, string] => [element.id, SEE_THROUGH]),
    ...highlighted.map((element): [string, string] => [element.id, color]),
  ]);
}

export function matchingElements(
  elements: IfcElement[],
  { text, ifcClass, storey }: { text: string; ifcClass: string | null; storey: string | null },
): IfcElement[] {
  const wanted = text.trim().toLowerCase();
  const hasText = (element: IfcElement) =>
    [element.label, element.id, element.ifcClass].some((value) => value?.toLowerCase().includes(wanted)) ||
    Object.values(element.properties).some(({ displayValue }) => displayValue.toLowerCase().includes(wanted));
  return elements.filter(
    (element) =>
      (ifcClass === null || element.ifcClass === ifcClass) &&
      (storey === null || element.storey === storey) &&
      (wanted === '' || hasText(element)),
  );
}

export function elementsWithout(elements: IfcElement[], key: string): IfcElement[] {
  return elements.filter((element) => !element.properties[key]?.displayValue.trim());
}

function csvCell(value: string | number): string {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function csvOf(rows: (string | number)[][]): string {
  return rows.map((row) => `${row.map(csvCell).join(',')}\r\n`).join('');
}

export function groupsCsv(
  groups: ElementGroup[],
  { groupBy, sumKey, units }: { groupBy: string; sumKey: string | null; units: string | null },
): string {
  const sumHeading = sumKey === null ? [] : [units === null ? sumKey : `${sumKey} (${units})`];
  const rows = groups.map(({ value, elements, sum }) => [value, elements.length, ...(sum === null ? [] : [sum])]);
  return csvOf([[groupBy, 'Count', ...sumHeading], ...rows]);
}
