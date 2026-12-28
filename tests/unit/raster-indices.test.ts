import { describe, it, expect } from 'vitest';
import { indexExpression, usualBand } from '../../src/raster/spectralIndices';
import { equalIntervals } from '../../src/raster/ReclassEditor';
import { computeBandMath } from '../../src/raster/operations';
import served from './fixtures/image-periods.json';

describe('spectral indices of the server', () => {
  // blue, green, red, nir, swir1 and swir2 of one cell
  const cell = [0.03, 0.06, 0.05, 0.45, 0.25, 0.15].map((value) => new Float32Array([value]));

  it.each([
    ['ndvi', 0.8],
    ['evi', 1 / 1.525],
    ['ndwi', -0.39 / 0.51],
    ['nbr', 0.5],
    ['ndmi', 0.2 / 0.7],
    ['ndbi', -0.2 / 0.7],
  ])('%s is computed from its usual bands', (kind, expected) => {
    const index = served.measures.find((measure) => measure.kind === kind)!;
    const expression = indexExpression(index, index.bands.map((band) => usualBand(band) + 1));

    const { data } = computeBandMath(cell, 1, 1, { expression }, null);

    expect(data[0]).toBeCloseTo(expected, 5);
  });
});

describe('equalIntervals', () => {
  it('splits the range into contiguous classes numbered from one', () => {
    const classes = equalIntervals(0, 100, 4);

    expect(classes).toHaveLength(4);
    expect(classes.map((c) => c.value)).toEqual([1, 2, 3, 4]);
    expect(classes[0].min).toBe(0);
    for (let i = 1; i < classes.length; i++) {
      expect(classes[i].min).toBe(classes[i - 1].max);
    }
  });

  it('pushes the top class past the maximum, which reclass excludes', () => {
    const classes = equalIntervals(0, 100, 4);
    expect(classes[3].max).toBeGreaterThan(100);
  });

  it('returns nothing for a non-finite range', () => {
    expect(equalIntervals(Infinity, -Infinity, 3)).toEqual([]);
  });
});
