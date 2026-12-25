import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { LegendPanel } from '../../src/features/symbology/LegendPanel';
import { useAgentLayerStore, type AgentLayer } from '../../src/store/agentLayers';
import { useTiles3dLayerStore } from '../../src/store/tiles3dLayers';
import {
  applySymbology,
  buildExpression,
  buildGraduated,
} from '../../src/features/symbology/symbology';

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

const scored = (values: number[]): AgentLayer => ({
  id: 'risk',
  name: 'Flood risk',
  color: '#3388ff',
  geojson: {
    type: 'FeatureCollection',
    features: values.map((risk) => ({
      type: 'Feature',
      properties: { risk },
      geometry: { type: 'Point', coordinates: [12.33, 45.44] },
    })),
  },
});

const renderPanel = () =>
  render(
    <MantineProvider>
      <LegendPanel />
    </MantineProvider>,
  );

describe('LegendPanel', () => {
  beforeEach(() => {
    useAgentLayerStore.setState({ layers: [], markers: [], generation: 0 });
  });

  afterEach(cleanup);

  it('says when there is nothing to describe', () => {
    renderPanel();
    expect(screen.getByText('No layers loaded')).toBeInTheDocument();
  });

  it('lists each class of a styled layer and names the field', () => {
    const layer = scored([0, 50, 100]);
    const sym = buildGraduated(layer, 'risk');
    if (!sym) throw new Error('expected graduated symbology');
    useAgentLayerStore.getState().setLayers([applySymbology(layer, sym)]);

    renderPanel();

    expect(screen.getByText('Flood risk')).toBeInTheDocument();
    expect(screen.getByText('by risk')).toBeInTheDocument();
    expect(screen.getAllByTestId('legend-entry')).toHaveLength(5);
    expect(screen.getByText('0 to 20')).toBeInTheDocument();
    expect(screen.getByText('80+')).toBeInTheDocument();
  });

  it('names an expression layer by its expression and sizes the swatches', () => {
    const layer = scored([0, 50, 100]);
    const sym = buildExpression(layer, 'risk * 2', 'viridis', [4, 12]);
    if (!sym) throw new Error('expected expression symbology');
    useAgentLayerStore.getState().setLayers([applySymbology(layer, sym)]);

    renderPanel();

    expect(screen.getByText('by risk * 2')).toBeInTheDocument();
    expect(screen.getAllByTestId('legend-entry')).toHaveLength(5);
    expect(screen.getByText('0')).toBeInTheDocument();
    expect(screen.getByText('200')).toBeInTheDocument();
    const swatches = screen.getAllByTestId('legend-swatch');
    expect(swatches[0]).toHaveStyle({ width: '8px' });
    expect(swatches[4]).toHaveStyle({ width: '24px' });
  });

  it('leaves out a layer that is switched off', () => {
    useAgentLayerStore.getState().setLayers([{ ...scored([0, 50]), visible: false }]);

    renderPanel();

    expect(screen.queryByText('Flood risk')).not.toBeInTheDocument();
    expect(screen.getByText('No layers loaded')).toBeInTheDocument();
  });

  it('shows an unstyled layer as its single colour', () => {
    useAgentLayerStore.getState().setLayers([scored([1])]);

    renderPanel();

    expect(screen.getAllByTestId('legend-entry')).toHaveLength(1);
    expect(screen.getByText('single colour')).toBeInTheDocument();
  });

  it('lists the range of a voxel layer under its variable', () => {
    const grid = { id: 'ocean', name: 'ocean.nc', url: '/ocean/tileset.json', visible: true };
    const provider = { names: ['temperature'], minimumValues: [[2]], maximumValues: [[28]] };
    useTiles3dLayerStore.setState({ layers: [grid], loadedVoxels: { ocean: { provider } as never } });
    renderPanel();

    expect(screen.getByTestId('legend-layer')).toHaveTextContent('ocean.nc by temperature');
    expect(screen.getAllByTestId('legend-entry').map((entry) => entry.textContent)).toEqual([
      '2', '8.5', '15', '21.5', '28',
    ]);
    useTiles3dLayerStore.setState({ layers: [], loadedVoxels: {} });
  });
});
