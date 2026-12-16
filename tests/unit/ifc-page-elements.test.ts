import { describe, expect, it } from 'vitest';
import { meshedContentsOf, resolveElementIds } from '../../src/features/elements/elementService';
import {
  CLASS_KEY,
  colorsOf,
  elementsWithout,
  groupElementsBy,
  groupsCsv,
  matchingElements,
  modelElements,
} from '../../src/ifcPage/elementGroups';
import { IfcElements, type WasmElement } from '../../src/ifcPage/ifcElements';
import { splitPropertyKey } from '../../src/ifcPage/propertySets';

const VOLUME = 'Qto_WallBaseQuantities.NetVolume';
const FIRE_RATING = 'Pset_WallCommon.FireRating';

function element(expressId: number, fields: Partial<WasmElement>): WasmElement {
  return {
    id: `id-${expressId}`,
    expressId,
    parentExpressId: null,
    treeKind: 'element',
    class: 'IfcWall',
    name: null,
    storey: null,
    baseHeight: null,
    shape: null,
    location: { longitude: 0, latitude: 0, height: expressId, radius: 1 },
    properties: [],
    ...fields,
  };
}

function house(): IfcElements {
  const volume = (value: number) => ({ key: VOLUME, value, units: 'm³' });
  return new IfcElements([
    element(1, { treeKind: 'subject', class: 'IfcProject', location: null }),
    element(2, { treeKind: 'model', class: 'IfcBuildingStorey', name: 'Ground', storey: 'Ground', parentExpressId: 1, baseHeight: 0, location: null }),
    element(3, { treeKind: 'model', class: 'IfcBuildingStorey', name: 'First', storey: 'First', parentExpressId: 1, baseHeight: 3, location: null }),
    element(4, {
      name: 'Front, left',
      storey: 'Ground',
      parentExpressId: 2,
      properties: [volume(2), { key: FIRE_RATING, value: 'REI60', units: null }],
    }),
    element(5, { name: 'Back', storey: 'Ground', parentExpressId: 2, properties: [volume(1.5), { key: FIRE_RATING, value: ' ', units: null }] }),
    element(6, { class: 'IfcStair', name: 'Stair', storey: 'First', parentExpressId: 3, location: null }),
    element(7, { class: 'IfcStairFlight', storey: 'First', parentExpressId: 6 }),
  ]);
}

describe('the elements of an IFC read in the browser', () => {
  it('lists the tree from the project down', async () => {
    const elements = house();

    const [project] = (await elements.getElementTreeChildren()).nodes;
    const storeys = (await elements.getElementTreeChildren({ nodeKey: project.key })).nodes;

    expect(project).toMatchObject({ kind: 'subject', label: 'IfcProject', hasChildren: true });
    expect(storeys.map(({ label, kind, baseHeight }) => [label, kind, baseHeight])).toEqual([
      ['Ground', 'model', 0],
      ['First', 'model', 3],
    ]);
    expect((await elements.getElementTreeParents('id-7')).path.map(({ id }) => id)).toEqual(['id-1', 'id-3', 'id-6', 'id-7']);
  });

  it('finds the drawn parts of a storey and of a stair with no mesh', async () => {
    const elements = house();
    const [, first] = (await elements.getElementTreeChildren({ nodeKey: 'id-1' })).nodes;

    expect((await meshedContentsOf(elements, first)).map(({ id }) => id)).toEqual(['id-7']);
    expect((await resolveElementIds(elements, ['id-6'])).located.map(({ id }) => id)).toEqual(['id-7']);
  });
});

describe('counting and checking', () => {
  it('adds up a quantity for each class, largest group first', () => {
    const groups = groupElementsBy(modelElements(house().byId.values()), { groupBy: CLASS_KEY, sumKey: VOLUME });

    expect(groups.map(({ value, elements, sum }) => [value, elements.length, sum])).toEqual([
      ['IfcWall', 2, 3.5],
      ['IfcStair', 1, 0],
      ['IfcStairFlight', 1, 0],
    ]);
    expect(colorsOf(groups).get('id-4')).toBe(groups[0].color);
    expect(colorsOf(groups).get('id-6')).not.toBe(groups[0].color);
  });

  it('quotes a csv cell that has a comma or a quote', () => {
    const elements = modelElements(house().byId.values()).slice(0, 1);
    const [group] = groupElementsBy(elements, { groupBy: CLASS_KEY, sumKey: VOLUME });

    const csv = groupsCsv([{ ...group, value: 'REI60, "tested"' }], { groupBy: FIRE_RATING, sumKey: VOLUME, units: 'm³' });

    expect(csv).toBe(`${FIRE_RATING},Count,${VOLUME} (m³)\r\n"REI60, ""tested""",1,2\r\n`);
  });

  it('counts a blank value as missing until it is set', () => {
    const elements = house();
    const walls = modelElements(elements.byId.values()).filter(({ ifcClass }) => ifcClass === 'IfcWall');
    expect(elementsWithout(walls, FIRE_RATING).map(({ id }) => id)).toEqual(['id-5']);

    const before = elements.setProperty([5], FIRE_RATING, 'REI90');

    expect(elementsWithout(walls, FIRE_RATING)).toEqual([]);
    elements.restoreProperty([5], FIRE_RATING, before);
    expect(elementsWithout(walls, FIRE_RATING).map(({ id }) => id)).toEqual(['id-5']);
  });

  it('searches names and property values within a class', () => {
    const elements = modelElements(house().byId.values());
    const search = (text: string, ifcClass: string | null) =>
      matchingElements(elements, { text, ifcClass, storey: null }).map(({ id }) => id);

    expect(search('rei60', null)).toEqual(['id-4']);
    expect(search('stair', 'IfcStairFlight')).toEqual(['id-7']);
  });

  it('adds properties to sets in the file only', () => {
    expect(splitPropertyKey(FIRE_RATING)).toEqual({ setName: 'Pset_WallCommon', name: 'FireRating' });
    expect(splitPropertyKey('Material[0].Name')).toBeNull();
    expect(splitPropertyKey('FireRating')).toBeNull();
  });
});
