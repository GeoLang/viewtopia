import type {
  ElementDetail,
  ElementFilter,
  ElementListRow,
  ElementProperty,
  ElementQueries,
  ElementTreeNode,
} from '../features/elements/elementService';

const ROOT_NODE_KEY = 'root';

// large models have thousands of these, and none of them is drawn
const CLASSES_LEFT_OUT_OF_THE_TREE = new Set(['IfcOpeningElement', 'IfcOpeningStandardCase', 'IfcDistributionPort']);

export interface ElementShape {
  minimum: [number, number, number];
  maximum: [number, number, number];
  area: number;
  volume: number;
}

export interface WasmElement {
  id: string;
  expressId: number;
  parentExpressId: number | null;
  treeKind: string;
  class: string;
  name: string | null;
  storey: string | null;
  baseHeight: number | null;
  location: { longitude: number; latitude: number; height: number; radius: number } | null;
  shape: ElementShape | null;
  properties: { key: string; value: string | number | boolean; units: string | null }[];
}

export interface IfcElement extends ElementDetail {
  expressId: number;
  treeKind: string;
  baseHeight: number | null;
  shape: ElementShape | null;
}

export function isRoom({ ifcClass }: { ifcClass: string }): boolean {
  return ifcClass === 'IfcSpace';
}

function propertyOf({ value, units }: Pick<WasmElement['properties'][number], 'value' | 'units'>): ElementProperty {
  return { value, units, displayValue: units === null ? String(value) : `${value} ${units}` };
}

function matches(element: IfcElement, filter: ElementFilter): boolean {
  return Object.entries(filter).every(([key, wanted]) => {
    if (key === '@classFullName') return element.ifcClass === wanted;
    if (key === '@storey') return element.storey === wanted;
    throw new Error(`The page has no filter called ${key}.`);
  });
}

export class IfcElements implements ElementQueries {
  readonly byId: ReadonlyMap<string, IfcElement>;
  private readonly byExpressId: ReadonlyMap<number, IfcElement>;
  private readonly childrenByParentId = new Map<string | null, IfcElement[]>();

  constructor(elements: WasmElement[]) {
    const idByExpressId = new Map(elements.map((element) => [element.expressId, element.id]));
    this.byId = new Map(
      elements.map((element): [string, IfcElement] => {
        const { id, expressId, parentExpressId, treeKind, storey, baseHeight, location, shape } = element;
        return [
          id,
          {
            id,
            expressId,
            treeKind,
            storey,
            baseHeight,
            shape,
            label: element.name ?? undefined,
            ifcClass: element.class,
            parentId: parentExpressId === null ? null : (idByExpressId.get(parentExpressId) ?? null),
            location: location
              ? {
                  center: { longitude: location.longitude, latitude: location.latitude, height: location.height },
                  radius: location.radius,
                }
              : undefined,
            properties: Object.fromEntries(
              element.properties.map((property) => [property.key, propertyOf(property)]),
            ),
          },
        ];
      }),
    );
    this.byExpressId = new Map([...this.byId.values()].map((element) => [element.expressId, element]));
    for (const element of this.byId.values()) {
      if (CLASSES_LEFT_OUT_OF_THE_TREE.has(element.ifcClass)) continue;
      const siblings = this.childrenByParentId.get(element.parentId);
      if (siblings) siblings.push(element);
      else this.childrenByParentId.set(element.parentId, [element]);
    }
  }

  private known(id: string): IfcElement {
    const element = this.byId.get(id);
    if (!element) throw new Error(`The model has no element ${id}.`);
    return element;
  }

  setProperty(expressIds: number[], key: string, value: ElementProperty['value']): (ElementProperty | undefined)[] {
    return expressIds.map((expressId) => {
      const { properties } = this.withExpressId(expressId);
      const before: ElementProperty | undefined = properties[key];
      properties[key] = propertyOf({ value, units: before?.units ?? null });
      return before;
    });
  }

  restoreProperty(expressIds: number[], key: string, before: (ElementProperty | undefined)[]): void {
    for (const [index, expressId] of expressIds.entries()) {
      const { properties } = this.withExpressId(expressId);
      const property = before[index];
      if (property) properties[key] = property;
      else delete properties[key];
    }
  }

  private withExpressId(expressId: number): IfcElement {
    const element = this.byExpressId.get(expressId);
    if (!element) throw new Error(`The model has no element #${expressId}.`);
    return element;
  }

  async listElements({ filter: { '@id': byIds, ...filter } = {} }: { filter?: ElementFilter } = {}) {
    const candidates = byIds
      ? (byIds as { $in: string[] }).$in.flatMap((id) => this.byId.get(id) ?? [])
      : [...this.byId.values()];
    const items: ElementListRow[] = candidates.filter((element) => matches(element, filter));
    return { items, total: items.length };
  }

  async getElement(elementId: string) {
    return this.known(elementId);
  }

  async getElementTreeChildren({ nodeKey = ROOT_NODE_KEY }: { nodeKey?: string } = {}) {
    const children = this.childrenByParentId.get(nodeKey === ROOT_NODE_KEY ? null : nodeKey) ?? [];
    const nodes = children.map(
      ({ id, label, ifcClass, treeKind, baseHeight }): ElementTreeNode => ({
        id,
        key: id,
        kind: treeKind,
        label: label ?? ifcClass,
        ifcClass,
        hasChildren: this.childrenByParentId.has(id),
        baseHeight: baseHeight ?? undefined,
      }),
    );
    return { nodes };
  }

  async getElementTreeParents(elementId: string) {
    const path: { id: string; kind: string }[] = [];
    let next: string | null = elementId;
    while (next !== null) {
      const { id, treeKind, parentId } = this.known(next);
      if (path.some((entry) => entry.id === id)) throw new Error(`The element ${id} is inside itself.`);
      path.unshift({ id, kind: treeKind });
      next = parentId;
    }
    return { path };
  }
}
