import { describe, it, expect } from 'vitest';
import { slopeAspect } from '../../src/plugins/point-sampling/index';

describe('point sampling derives slope and aspect from neighbour elevations', () => {
  it('gives the downhill bearing of the neighbour cross', () => {
    // drops 20 m over 200 m towards the east
    const east = slopeAspect({ east: 90, west: 110, north: 100, south: 100 }, 100);
    expect(east.slope).toBeCloseTo(5.71, 2);
    expect(east.aspect).toBeCloseTo(90, 6);

    const north = slopeAspect({ east: 100, west: 100, north: 90, south: 110 }, 100);
    expect(north.aspect).toBeCloseTo(0, 6);
  });

  it('leaves aspect undefined on flat ground', () => {
    expect(slopeAspect({ east: 50, west: 50, north: 50, south: 50 }, 100)).toEqual({
      slope: 0,
      aspect: null,
    });
  });
});
