import { readdirSync, readFileSync } from 'node:fs';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';

const wasmBytes = readFileSync('src/features/symbology/sld-wasm/fenestra_sld_wasm_bg.wasm');

vi.mock('../../src/features/symbology/sld-wasm/fenestra_sld_wasm', async (original) => {
  const wasm = await original<typeof import('../../src/features/symbology/sld-wasm/fenestra_sld_wasm')>();
  // jsdom has no address to fetch the module from
  return { ...wasm, default: async () => wasm.initSync({ module: wasmBytes }) };
});

import { SymbologyEditor } from '../../src/features/symbology/SymbologyEditor';
import { convertSld } from '../../src/features/symbology/sldConversion';
import { useAgentLayerStore, type AgentLayer } from '../../src/store/agentLayers';

window.matchMedia = vi.fn().mockReturnValue({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const landuse = (): AgentLayer => ({
  id: 'landuse',
  name: 'Landuse',
  color: '#ff0000',
  geojson: {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { type: 'forest' },
        geometry: {
          type: 'Polygon',
          coordinates: [[[12, 45], [13, 45], [13, 46], [12, 46], [12, 45]]],
        },
      },
      {
        type: 'Feature',
        properties: { type: 'water' },
        geometry: {
          type: 'Polygon',
          coordinates: [[[14, 45], [15, 45], [15, 46], [14, 46], [14, 45]]],
        },
      },
    ],
  },
});

beforeEach(() => {
  cleanup();
  useAgentLayerStore.setState({
    layers: [],
    rasterLayers: [],
    editingRasterId: null,
    markers: [],
    generation: 0,
  });
});

const FIXTURES = 'tests/fixtures/sld';
const readFixture = (name: string) => readFileSync(`${FIXTURES}/${name}`, 'utf8');

describe('convertSld', () => {
  const answers = JSON.parse(readFixture('answers.json'));

  it.each(readdirSync(FIXTURES).filter((name) => name.endsWith('.sld')))(
    'answers %s as fenestra does',
    async (name) => {
      const answer = await convertSld(readFixture(name)).catch((failure: Error) => ({ error: failure.message }));
      expect(answers[name]).toBeDefined();
      expect(answer).toEqual(answers[name]);
    },
  );
});

/** The editor as the layer panel mounts it: fed the layer straight from the store. */
function LiveSymbologyEditor({ layerId }: { layerId: string }) {
  const layer = useAgentLayerStore((s) => s.layers.find((l) => l.id === layerId));
  return layer ? <SymbologyEditor layer={layer} /> : null;
}

describe('importing an SLD onto a layer', () => {
  const showEditor = () => {
    act(() => {
      useAgentLayerStore.getState().addLayer(landuse());
    });
    render(
      <MantineProvider>
        <LiveSymbologyEditor layerId="landuse" />
      </MantineProvider>,
    );
  };

  const chooseFile = (name: string) => {
    const input = document.querySelector('input[type="file"]');
    if (!(input instanceof HTMLInputElement)) throw new Error('no file input rendered');
    fireEvent.change(input, { target: { files: [new File([readFixture(name)], name)] } });
  };

  it('applies the symbology and bakes the class colours in', async () => {
    showEditor();
    chooseFile('categorized.sld');

    expect(await screen.findByTestId('sld-applied')).toHaveTextContent('landuse / by-type');
    const [layer] = useAgentLayerStore.getState().layers;
    expect(layer.symbology).toEqual({
      kind: 'categorized',
      field: 'type',
      categories: [
        { value: 'forest', color: '#1B7837' },
        { value: 'water', color: '#2166AC' },
      ],
    });
    const [forest, water] = layer.geojson.features;
    expect(forest.properties?.fill).toBe('#1B7837');
    expect(water.properties?.fill).toBe('#2166AC');
  });

  it('lists everything the conversion could not carry', async () => {
    showEditor();
    chooseFile('not-carried.sld');

    const listed = await screen.findByTestId('sld-unsupported');
    expect(listed).toHaveTextContent('Not carried across (6)');
    expect(listed).toHaveTextContent('TextSymbolizer: labels are dropped');
    expect(listed).toHaveTextContent('And (big-towns): rule dropped');
  });

  it('says the file classified nothing and leaves the layer alone', async () => {
    showEditor();
    chooseFile('single-colour.sld');

    expect(await screen.findByTestId('sld-nothing-classified')).toHaveTextContent(
      'classifies nothing by a property',
    );
    expect(useAgentLayerStore.getState().layers[0].symbology).toBeUndefined();
    expect(screen.getByTestId('sld-unsupported')).toHaveTextContent('rule 1');
  });

  it('shows why a document was rejected', async () => {
    showEditor();
    chooseFile('not-xml.sld');

    expect(await screen.findByTestId('sld-error')).toHaveTextContent('no NamedLayer in SLD document');
    expect(useAgentLayerStore.getState().layers[0].symbology).toBeUndefined();
  });
});
