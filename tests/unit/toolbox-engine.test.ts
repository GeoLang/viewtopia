import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/workerCall', () => ({
  createWorkerCall: () => async () => ({ type: 'FeatureCollection', features: [] }),
}));

import { runTool, type ToolParams } from '../../src/toolbox/engine';

const PARAMS: ToolParams = {
  distance: 1000,
  segments: 8,
  tolerance: 10,
  field: '',
  extent: null,
  cellSize: 1000,
  predicate: 'nearest',
  prefix: 'src_',
  dependent: '',
  explanatory: [],
  categories: [],
  value: '',
  neighbourRule: 'nearest',
  neighbourCount: 8,
  neighbourDistance: 10000,
  kernel: 'bisquare',
  bandwidthKind: 'adaptive',
  bandwidthChoice: 'aicc',
  bandwidthCount: 100,
  bandwidthDistance: 100000,
};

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
