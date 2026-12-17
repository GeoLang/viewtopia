import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { GeoJsonDataSource, type Entity, type Viewer } from 'cesium';

const globe = vi.hoisted(() => ({ viewer: null as unknown }));
vi.mock('../../src/viewer/registry', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/viewer/registry')>()),
  getActiveCesiumViewer: () => globe.viewer as Viewer | null,
}));

import { ChartsPanel } from '../../src/components/tools/ChartsPanel';
import { DataTablePanel } from '../../src/components/tools/DataTablePanel';
import { useSpaceTimeStore } from '../../src/features/spacetime/store';
import { useAgentLayerStore } from '../../src/store/agentLayers';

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
Element.prototype.scrollIntoView = vi.fn();

const square = (west: number, south: number): GeoJSON.Position[][] => [
  [
    [west, south],
    [west + 1, south],
    [west + 1, south + 1],
    [west, south + 1],
    [west, south],
  ],
];

const COUNTRIES: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { country: 'Islands', population: 100 },
      geometry: {
        type: 'MultiPolygon',
        coordinates: [square(10, 0), square(12, 0), square(14, 0), square(16, 0)],
      },
    },
    {
      type: 'Feature',
      properties: { country: 'Mainland', population: 700 },
      geometry: { type: 'Polygon', coordinates: square(40, 20) },
    },
  ],
};

function showPanel(panel: React.ReactNode) {
  render(<MantineProvider>{panel}</MantineProvider>);
}

function pick(label: string, option: string) {
  fireEvent.click(screen.getByRole('textbox', { name: label }));
  fireEvent.click(within(screen.getByRole('listbox', { name: label })).getByText(option));
}

function openTable() {
  showPanel(<DataTablePanel onClose={() => {}} />);
  fireEvent.click(screen.getByPlaceholderText('Select layer…'));
  fireEvent.click(screen.getByText('agent-layer-countries (2)'));
}

describe('a layer with a multipart feature', () => {
  beforeEach(() => {
    useAgentLayerStore.setState({ layers: [], rasterLayers: [], markers: [] });
    useSpaceTimeStore.setState({ flyToTarget: null });
    useAgentLayerStore
      .getState()
      .addLayer({ id: 'countries', name: 'countries', color: '#fff', geojson: COUNTRIES }, false);
  });

  afterEach(() => {
    globe.viewer = null;
  });

  it('has one table row per feature, and the statistics weigh each once', () => {
    openTable();

    expect(screen.getAllByRole('row').slice(1)).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Stats' }));
    pick('Column', 'population');
    expect(screen.getByTestId('attr-stats')).toHaveTextContent('count 2');
    expect(screen.getByTestId('attr-stats')).toHaveTextContent('mean 400 · median 400');
  });

  it('is charted with one value per feature', () => {
    showPanel(<ChartsPanel onClose={() => {}} />);
    pick('Layer', 'agent-layer-countries (2)');
    pick('Attribute', 'country');

    expect(screen.getByTestId('charts-count')).toHaveTextContent('2 features');
  });

  it('moves the map to the clicked row when the globe is not on screen', () => {
    openTable();
    fireEvent.click(screen.getByText('Mainland'));

    expect(useSpaceTimeStore.getState().flyToTarget).toMatchObject({ lng: 40.5, lat: 20.5 });
  });

  it('flies the globe to every part of the clicked row', async () => {
    const source = await GeoJsonDataSource.load(COUNTRIES);
    source.name = 'agent-layer-countries';
    const listeners = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
    const viewer = {
      selectedEntity: undefined as Entity | undefined,
      flyTo: vi.fn(async () => true),
      isDestroyed: () => false,
      dataSources: {
        length: 1,
        get: () => source,
        getByName: () => [source],
        dataSourceAdded: listeners,
        dataSourceRemoved: listeners,
      },
    };
    globe.viewer = viewer;
    openTable();

    fireEvent.click(screen.getByText('Islands'));
    expect(viewer.flyTo).toHaveBeenLastCalledWith(
      source.entities.values.slice(0, 4),
      expect.anything(),
    );

    fireEvent.click(screen.getByText('Mainland'));
    expect(viewer.selectedEntity?.properties?.getValue()).toMatchObject({ country: 'Mainland' });
  });
});
