import { describe, expect, it } from 'vitest';
import { changesCsv, compareModels } from '../../src/ifcPage/compareModels';
import type { ElementShape, IfcElement } from '../../src/ifcPage/ifcElements';

function box(x: number, length = 2): ElementShape {
  return { minimum: [x, 0, 0], maximum: [x + length, 1, 1], area: 4 * length + 2, volume: length };
}

function wall(id: string, fields: Partial<IfcElement> = {}): IfcElement {
  return {
    id,
    expressId: 1,
    treeKind: 'element',
    parentId: null,
    ifcClass: 'IfcWall',
    label: 'Wall',
    storey: 'Ground',
    baseHeight: 0,
    shape: box(0),
    location: undefined,
    properties: {},
    ...fields,
  };
}

const rating = (value: string | number) => ({ FireRating: { value, units: null, displayValue: String(value) } });

describe('compareModels', () => {
  it('reports added, removed, moved, reshaped and other data by GlobalId', () => {
    const { changes, unchangedCount, matchedByShapeCount } = compareModels(
      [
        wall('same'),
        wall('moved', { shape: box(10) }),
        wall('reshaped', { shape: box(20) }),
        wall('data', { shape: box(30), properties: rating('REI30') }),
        wall('removed', { shape: box(40) }),
      ],
      [
        wall('same'),
        wall('moved', { shape: box(10.5) }),
        wall('reshaped', { shape: box(20, 3) }),
        wall('data', { shape: box(30), properties: rating('REI60') }),
        wall('added', { shape: box(50) }),
      ],
    );

    expect(
      changes.map((change) => [
        change.kind === 'removed' ? change.older.id : change.newer.id,
        change.kind === 'changed' ? change.geometry : change.kind,
      ]),
    ).toEqual([
      ['moved', 'moved'],
      ['reshaped', 'reshaped'],
      ['data', 'same'],
      ['added', 'added'],
      ['removed', 'removed'],
    ]);
    const data = changes.find((change) => change.kind === 'changed' && change.newer.id === 'data');
    expect(data).toMatchObject({ properties: [{ key: 'FireRating', older: 'REI30', newer: 'REI60' }] });
    expect(unchangedCount).toBe(1);
    expect(matchedByShapeCount).toBe(0);
  });

  it('matches elements with new GlobalIds by class, shape and position', () => {
    const { changes, unchangedCount, matchedByShapeCount } = compareModels(
      [wall('old-1'), wall('old-2', { shape: box(10) }), wall('old-slab', { ifcClass: 'IfcSlab', shape: box(20) })],
      [wall('new-1', { shape: box(0.0005) }), wall('new-2', { shape: box(10) }), wall('new-3', { shape: box(20) })],
    );

    expect(matchedByShapeCount).toBe(2);
    expect(unchangedCount).toBe(2);
    expect(changes.map((change) => change.kind)).toEqual(['added', 'removed']);
  });

  it('pairs each older element once when two have the same shape and place', () => {
    const { changes, matchedByShapeCount } = compareModels(
      [wall('old-inner', { label: 'Inner' }), wall('old-outer', { label: 'Outer' })],
      [wall('new-outer', { label: 'Outer' }), wall('new-inner', { label: 'Inner' })],
    );

    expect(matchedByShapeCount).toBe(2);
    expect(changes).toEqual([]);
  });

  it('ignores rounding in numeric properties', () => {
    const { unchangedCount } = compareModels(
      [wall('a', { properties: rating(1.23456789) })],
      [wall('a', { properties: rating(1.2345679) })],
    );

    expect(unchangedCount).toBe(1);
  });
});

it('writes one csv row per change and per changed property', () => {
  const { changes } = compareModels(
    [wall('a', { properties: rating('REI30') })],
    [wall('a', { shape: box(1), properties: rating('REI60') }), wall('b', { shape: box(9) })],
  );

  expect(changesCsv(changes).trimEnd().split('\r\n')).toEqual([
    'GlobalId,Class,Name,Storey,Change,Property,Older,Newer',
    'a,IfcWall,Wall,Ground,moved,,,',
    'a,IfcWall,Wall,Ground,property,FireRating,REI30,REI60',
    'b,IfcWall,Wall,Ground,added,,,',
  ]);
});
