import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/toolbox/engine', () => ({ runTool: vi.fn() }));

import '../../src/actions/toolbox';
import { runAction } from '../../src/actions/registry';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { useDrawStore } from '../../src/store/draw';
import { runTool } from '../../src/toolbox/engine';

function road(name: string): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { name },
        geometry: { type: 'LineString', coordinates: [[7, 45], [7, 45.02]] },
      },
    ],
  };
}

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

const layerNames = () => useAgentLayerStore.getState().layers.map((layer) => layer.name);

describe('toolbox.run', () => {
  beforeEach(() => {
    vi.mocked(runTool).mockReset();
    useDrawStore.setState({ features: [] });
    useAgentLayerStore.setState({ layers: [], rasterLayers: [], markers: [] });
    const { addLayer } = useAgentLayerStore.getState();
    addLayer({ id: 'a', name: 'Roads', geojson: road('a') }, false);
    addLayer({ id: 'b', name: 'Rivers', geojson: road('b') }, false);
  });

  it('runs the tool on the named layer and adds the result with its warning', async () => {
    vi.mocked(runTool).mockResolvedValue({
      kind: 'features',
      geojson: road('result'),
      warning: '1 of 2 features were left out.',
    });

    const { text } = await runAction('toolbox.run', {
      tool: 'parallel-lines',
      layer: 'roads',
      distance: -25,
      layer_name: 'Kerb',
    });

    const [tool, inputs, params] = vi.mocked(runTool).mock.calls[0];
    expect(tool).toBe('parallel-lines');
    expect(inputs).toEqual({ a: road('a'), b: null });
    expect(params.distance).toBe(-25);
    expect(layerNames()).toEqual(['Roads', 'Rivers', 'Kerb']);
    expect(text).toContain('added 1 features as "Kerb"');
    expect(text).toContain('left out');
  });

  it('passes the second layer of a symmetric difference, and adds nothing when it is empty', async () => {
    vi.mocked(runTool).mockResolvedValue({ kind: 'features', geojson: EMPTY });

    const { text } = await runAction('toolbox.run', {
      tool: 'symmetric-difference',
      layer: 'Roads',
      second_layer: 'Rivers',
    });

    expect(vi.mocked(runTool).mock.calls[0][1].b).toEqual(road('b'));
    expect(layerNames()).toEqual(['Roads', 'Rivers']);
    expect(text).toContain('no layer was added');
  });

  it('asks for a missing distance or second layer before it runs', async () => {
    await expect(
      runAction('toolbox.run', { tool: 'points-along-lines', layer: 'Roads' }),
    ).rejects.toThrow('needs a distance');
    await expect(
      runAction('toolbox.run', { tool: 'symmetric-difference', layer: 'Roads' }),
    ).rejects.toThrow('needs a second_layer');
    expect(runTool).not.toHaveBeenCalled();
  });
});
