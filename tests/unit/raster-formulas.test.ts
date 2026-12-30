import { describe, expect, it } from 'vitest';
import { equalClasses } from '../../src/features/rasterTools/equalClasses';
import { indexFormula, usualBand } from '../../src/features/rasterTools/spectralIndices';
import served from './fixtures/image-periods.json';

describe('formulas of the served indices', () => {
  // blue, green, red, nir, swir1 and swir2 of one cell
  const cell = [0.03, 0.06, 0.05, 0.45, 0.25, 0.15];

  it.each([
    ['ndvi', 0.8],
    ['evi', 1 / 1.525],
    ['ndwi', -0.39 / 0.51],
    ['nbr', 0.5],
    ['ndmi', 0.2 / 0.7],
    ['ndbi', -0.2 / 0.7],
  ])('%s reads its usual bands, counted from b0', (kind, expected) => {
    const index = served.measures.find((measure) => measure.kind === kind)!;
    const formula = indexFormula(index, index.bands.map(usualBand));
    const evaluate = new Function(...cell.map((_, band) => `b${band}`), `return ${formula};`);
    expect(evaluate(...cell)).toBeCloseTo(expected, 5);
  });
});

describe('equalClasses', () => {
  it('splits the range into classes that touch, with the highest value in the last one', () => {
    const classes = equalClasses({ lowest: -0.2, highest: 0.7 }, 3);
    expect(classes.map(({ min, value }) => [min, value])).toEqual([[-0.2, 1], [0.1, 2], [0.4, 3]]);
    expect(classes.map(({ max }) => max).slice(0, 2)).toEqual([0.1, 0.4]);
    expect(classes[2].max).toBeGreaterThan(0.7);
    expect(classes[2].max).toBeLessThan(0.71);
  });
});
