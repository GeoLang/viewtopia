import { expect, it } from 'vitest';
import { propsToRows } from '../../src/store/featurePicker';

it('leaves out properties with no value', () => {
  expect(propsToRows({ layer: 'walls', handle: undefined, block: null, count: 0, note: '' })).toEqual([
    { id: 'layer', value: 'walls' },
    { id: 'count', value: '0' },
    { id: 'note', value: '' },
  ]);
});

it('writes BigInt values, alone and inside lists', () => {
  const population = 9_007_199_254_740_993n;
  expect(propsToRows({ population, history: [population, 2n], tags: { osm: 7n } })).toEqual([
    { id: 'population', value: '9007199254740993' },
    { id: 'history', value: '["9007199254740993","2"]' },
    { id: 'tags', value: '{"osm":"7"}' },
  ]);
});
