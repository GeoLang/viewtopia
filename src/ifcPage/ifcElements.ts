import type {
  ElementDetail,
  ElementFilter,
  ElementListRow,
  ElementProperty,
  ElementQueries,
  ElementTreeNode,
} from '../features/elements/elementService';

const ROOT_NODE_KEY = 'root';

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
  properties: { key: string; value: string | number | boolean; units: string | null }[];
}

export interface IfcElement extends ElementDetail {
  expressId: number;
  treeKind: string;
  baseHeight: number | null;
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
  private readonly childrenByParentId = new Map<string | null, IfcElement[]>();

  constructor(elements: WasmElement[]) {
    const idByExpressId = new Map(elements.map((element) => [element.expressId, element.id]));
    this.byId = new Map(
      elements.map((element): [string, IfcElement] => {
        const { id, expressId, parentExpressId, treeKind, storey, baseHeight, location } = element;
        return [
          id,
          {
            id,
            expressId,
            treeKind,
            storey,
            baseHeight,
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
    for (const element of this.byId.values()) {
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

  setProperty(ids: Iterable<string>, key: string, value: ElementProperty['value']): void {
    for (const id of ids) {
      const { properties } = this.known(id);
      properties[key] = propertyOf({ value, units: properties[key]?.units ?? null });
    }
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
