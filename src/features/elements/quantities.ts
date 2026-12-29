import {
  groupElements,
  readElementJson,
  sendElementChange,
  type ElementFilter,
} from './elementService';

const LARGEST_PROPERTY_PAGE = 1000;
// tiletopia refuses more groups in one grouping
export const MOST_GROUPS = 100;

export type PropertyValue = string | number | boolean;

export interface QuantityGroup {
  name: string;
  filter: ElementFilter;
}

export interface Grouping {
  id: string;
  name: string;
  groups: QuantityGroup[];
}

export interface Quantities {
  elements: number;
  elementsWithoutVolume: number;
  cubicMetres: number;
  cubicMetresWithFactor: number;
  kgCo2e: number;
}

export interface GroupingQuantities {
  name: string;
  groups: (Quantities & { name: string })[];
  notGrouped: Quantities;
  hasCarbonFactors: boolean;
}

export interface ModelGroupings {
  baseAssetId: string;
  items: Grouping[];
}

export function listGroupings(assetId: string): Promise<ModelGroupings> {
  return readElementJson(assetId, 'groupings');
}

export function readQuantities(assetId: string, groupingId: string): Promise<GroupingQuantities> {
  return readElementJson(assetId, `groupings/${encodeURIComponent(groupingId)}/quantities`);
}

export async function saveGrouping(assetId: string, { id, name, groups }: Grouping): Promise<void> {
  await sendElementChange(assetId, `groupings/${encodeURIComponent(id)}`, 'PUT', { name, groups });
}

export async function deleteGrouping(assetId: string, groupingId: string): Promise<void> {
  await sendElementChange(assetId, `groupings/${encodeURIComponent(groupingId)}`, 'DELETE');
}

export async function listPropertyKeys(assetId: string): Promise<string[]> {
  const keys = new Set<string>();
  let read = 0;
  let total = 0;
  let page = 1;
  do {
    const body = await readElementJson<{ items: { name: string }[]; total: number }>(
      assetId,
      'elements/properties',
      { limit: LARGEST_PROPERTY_PAGE, page },
    );
    for (const { name } of body.items) keys.add(name);
    read += body.items.length;
    total = body.total;
    page += 1;
    if (body.items.length === 0) break;
  } while (read < total);
  return [...keys];
}

export async function listPropertyValues(assetId: string, key: string): Promise<PropertyValue[]> {
  const { groups } = await groupElements(assetId, key);
  return groups.flatMap(({ value }) => (value === null ? [] : [value]));
}

export function valuesFilter(key: string, values: PropertyValue[]): ElementFilter {
  return { [key]: { $in: values } };
}

export interface GroupValues {
  key: string;
  values: PropertyValue[];
}

export function groupValuesOf(filter: ElementFilter): GroupValues | null {
  const entries = Object.entries(filter);
  if (entries.length !== 1) return null;
  const [[key, condition]] = entries;
  if (key.startsWith('$') || typeof condition !== 'object' || condition === null) return null;
  const operators = Object.entries(condition);
  if (operators.length !== 1 || operators[0][0] !== '$in') return null;
  return { key, values: operators[0][1] as PropertyValue[] };
}

export function groupingKeyOf({ groups }: Grouping): string | null {
  const keys = new Set(groups.map(({ filter }) => groupValuesOf(filter)?.key ?? null));
  return keys.size === 1 ? [...keys][0] : null;
}

export function sumOf(parts: Quantities[]): Quantities {
  return parts.reduce<Quantities>(
    (total, part) => ({
      elements: total.elements + part.elements,
      elementsWithoutVolume: total.elementsWithoutVolume + part.elementsWithoutVolume,
      cubicMetres: total.cubicMetres + part.cubicMetres,
      cubicMetresWithFactor: total.cubicMetresWithFactor + part.cubicMetresWithFactor,
      kgCo2e: total.kgCo2e + part.kgCo2e,
    }),
    { elements: 0, elementsWithoutVolume: 0, cubicMetres: 0, cubicMetresWithFactor: 0, kgCo2e: 0 },
  );
}

export function totalOf({ groups, notGrouped }: GroupingQuantities): Quantities {
  return sumOf([...groups, notGrouped]);
}
