import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MantineProvider } from '@mantine/core';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const wasmBytes = readFileSync(
  join(process.cwd(), 'src/features/symbology/class-breaks-wasm/jung_classification_wasm_bg.wasm'),
);

vi.mock('../../src/features/symbology/class-breaks-wasm/jung_classification_wasm', async (original) => {
  const wasm = await original<typeof import('../../src/features/symbology/class-breaks-wasm/jung_classification_wasm')>();
  // jsdom has no address to fetch the module from
  return { ...wasm, default: async () => wasm.initSync({ module: wasmBytes }) };
});

import { classifyGraduated } from '../../src/features/symbology/classBreaks';
import { qmlToSymbology, symbologyToQml } from '../../src/features/symbology/qmlStyle';
import { SymbologyEditor } from '../../src/features/symbology/SymbologyEditor';
import { applySymbology, buildGraduated } from '../../src/features/symbology/symbology';
import { useAgentLayerStore, type AgentLayer } from '../../src/store/agentLayers';

const layerOf = (values: (number | null)[]): AgentLayer => ({
  id: 'towns',
  name: 'Towns',
  color: '#3388ff',
  geojson: {
    type: 'FeatureCollection',
    features: values.map((people, index) => ({
      type: 'Feature',
      properties: { people },
      geometry: { type: 'Point', coordinates: [index / 100, 46] },
    })),
  },
});

const classify = (values: (number | null)[], method: 'natural' | 'standard-deviation') =>
  classifyGraduated(layerOf(values), 'people', method, 3, 'viridis');

describe('statistical class breaks', () => {
  it('put natural breaks at the gaps between groups of values', async () => {
    const graduated = await classify([1, 2, 3, null, 20, 21, 22, 50, 51], 'natural');
    expect(graduated?.breaks).toEqual([1, 20, 50]);
    expect(graduated?.colors).toHaveLength(3);
  });

  it('start at the lowest value and then at whole deviations inside the range', async () => {
    // mean 5, deviation 2, so 1, 3, 5, 7 and 9, and 1 is under the lowest value
    const graduated = await classify([2, 4, 4, 4, 5, 5, 7, 9], 'standard-deviation');
    expect(graduated?.breaks).toEqual([2, 3, 5, 7, 9]);
  });

  it('give nothing for a column with one value', async () => {
    expect(await classify([4, 4, 4], 'natural')).toBeNull();
  });

  it('keep their method in a QGIS style and back', async () => {
    for (const [method, id] of [['natural', 'Jenks'], ['standard-deviation', 'StdDev']] as const) {
      const layer = layerOf([1, 2, 3, 20, 21, 22, 50, 51]);
      const graduated = await classifyGraduated(layer, 'people', method, 3, 'viridis');
      const written = symbologyToQml(applySymbology(layer, graduated!));
      expect(written).toContain(`<classificationMethod id="${id}"/>`);
      expect(qmlToSymbology(written).symbology).toMatchObject({ method, breaks: graduated!.breaks });
    }
  });
});

const click = (element: Element) => act(async () => { fireEvent.click(element); });

function LiveEditor() {
  const layer = useAgentLayerStore((state) => state.layers[0]);
  return <SymbologyEditor layer={layer} />;
}

describe('the style editor', () => {
  beforeEach(() => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
    globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
    Element.prototype.scrollIntoView = vi.fn();
    const layer = layerOf([1, 2, 3, 20, 21, 22, 50, 51]);
    useAgentLayerStore.setState({ layers: [applySymbology(layer, buildGraduated(layer, 'people', 'equal', 3)!)] });
  });
  afterEach(cleanup);

  const shown = () => useAgentLayerStore.getState().layers[0].symbology;

  it('switches to natural breaks with the class count, and hides the count for deviations', async () => {
    render(<MantineProvider env="test"><LiveEditor /></MantineProvider>);
    await click(screen.getByTestId('agent-layer-method'));
    await click(await screen.findByRole('option', { name: 'Natural breaks' }));
    await waitFor(() => expect(shown()).toMatchObject({ method: 'natural', breaks: [1, 20, 50] }));
    expect(screen.getByTestId('agent-layer-classes')).toBeTruthy();

    await click(screen.getByTestId('agent-layer-method'));
    await click(await screen.findByRole('option', { name: 'Standard deviation' }));
    await waitFor(() => expect(shown()).toMatchObject({ method: 'standard-deviation' }));
    expect(screen.queryByTestId('agent-layer-classes')).toBeNull();
  });
});
