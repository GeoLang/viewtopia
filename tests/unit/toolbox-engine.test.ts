import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/workerCall', () => ({
  createWorkerCall: () => async () => ({ type: 'FeatureCollection', features: [] }),
}));

import { DEFAULT_PARAMS } from '../../src/toolbox/catalog';
import { runTool, type ToolParams } from '../../src/toolbox/engine';

const PARAMS: ToolParams = { ...DEFAULT_PARAMS, extent: null, distance: 1000, predicate: 'nearest' };

const point = (longitude: number, latitude: number): GeoJSON.Feature => ({
  type: 'Feature',
  properties: {},
  geometry: { type: 'Point', coordinates: [longitude, latitude] },
});

const TORONTO_TO_IQALUIT: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [point(-79.38, 43.65), point(-68.52, 63.75)],
};

const warningOf = async (...run: Parameters<typeof runTool>) => {
  const output = await runTool(...run);
  return output.kind === 'features' ? output.warning : undefined;
};

describe('the distance warning of a run', () => {
  it('covers the tools that measure across the whole layer', async () => {
    const inputs = { a: TORONTO_TO_IQALUIT, b: TORONTO_TO_IQALUIT };
    const extent: ToolParams['extent'] = [-80, 43.65, -68, 63.75];

    expect(await warningOf('spatial-join', inputs, PARAMS)).toContain('25% off');
    expect(await warningOf('voronoi', inputs, { ...PARAMS, extent })).toContain('25% off');
    expect(await warningOf('grid-square', inputs, { ...PARAMS, extent })).toContain('25% off');
  });

  it('leaves out tools that measure nothing or take each feature on its own', async () => {
    const inputs = { a: TORONTO_TO_IQALUIT, b: TORONTO_TO_IQALUIT };

    expect(await warningOf('buffer', inputs, PARAMS)).toBeNull();
    expect(await warningOf('simplify', inputs, PARAMS)).toBeNull();
    expect(
      await warningOf('spatial-join', inputs, { ...PARAMS, predicate: 'intersects' }),
    ).toBeNull();
  });
});

describe('a run on lines', () => {
  const road: GeoJSON.FeatureCollection = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: [[7, 45], [8, 45]] },
      },
    ],
  };

  it('is refused when the distance gives more features than a map can draw', async () => {
    // one degree of longitude at 45 north is about 79 km
    const inputs = { a: road, b: null };
    await expect(runTool('points-along-lines', inputs, { ...PARAMS, distance: 0.1 })).rejects.toThrow(
      /gives 78\d{4} features/,
    );
    await expect(runTool('split-lines', inputs, PARAMS)).resolves.toBeDefined();
  });

  it('counts the lines that gave no result', async () => {
    const inputs = { a: road, b: null };
    expect(await warningOf('lines-to-areas', inputs, PARAMS)).toBe(
      '1 of 1 features were left out, because their lines are not closed around an area.',
    );
    expect(await warningOf('parallel-lines', inputs, PARAMS)).toContain('1 of 1 features');
  });
});
