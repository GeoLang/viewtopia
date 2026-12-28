import '@testing-library/jest-dom/vitest';
import { MantineProvider } from '@mantine/core';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FeaturePickerPanel } from '../../src/components/tools/FeaturePickerPanel';
import { useAuthStore } from '../../src/features/auth/store';
import { useFeaturePickerStore } from '../../src/store/featurePicker';
import { useOgcLayerStore, type OGCLayer } from '../../src/store/ogcLayers';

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

const imagery = (asset: string, name: string, visible = true): OGCLayer => ({
  id: name,
  name,
  type: 'xyz',
  url: `/tiles/v1/assets/${asset}/imagery/{z}/{x}/{y}.png?tile_key=k`,
  visible,
});

const ANSWERS: Record<string, { status: number; body: unknown }> = {
  bands: { status: 200, body: { bands: [1, 2, 4], values: [[120, 340.5, null]] } },
  foreign: { status: 404, body: { error: 'no asset foreign' } },
  terrain: { status: 200, body: { bands: [1], values: [[812.25]] } },
};

beforeEach(() => {
  useAuthStore.setState({ token: 'a-token' });
  useOgcLayerStore.setState({
    layers: [
      imagery('bands', 'Satellite'),
      imagery('foreign', 'Shared picture'),
      imagery('hidden', 'Hidden', false),
      { id: 'osm', name: 'OSM', type: 'xyz', url: 'https://tiles.example.org/{z}/{x}/{y}.png' },
    ],
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init: RequestInit) => {
      const { raster } = JSON.parse(String(init.body)) as { raster: 'terrain' | { asset: string } };
      const { status, body } = ANSWERS[raster === 'terrain' ? raster : raster.asset];
      return new Response(JSON.stringify(body), { status });
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useAuthStore.setState({ token: null });
  useOgcLayerStore.setState({ layers: [] });
  useFeaturePickerStore.setState({ enabled: false, place: null, selected: null });
});

it('shows the values of the visible rasters under the click, the top one first', async () => {
  useFeaturePickerStore.setState({ enabled: true, place: [7.5, 46.5] });
  render(
    <MantineProvider>
      <FeaturePickerPanel onClose={() => {}} />
    </MantineProvider>,
  );
  await waitFor(() => expect(screen.getByText('812.25')).toBeInTheDocument());
  const rows = screen.getAllByTestId('raster-value-row');
  expect(rows).toHaveLength(3);
  expect(rows[0]).toHaveTextContent('Shared picture');
  expect(rows[0]).toHaveTextContent('Only the owner of this raster can read its values.');
  expect(rows[1]).toHaveTextContent('b1 120, b2 340.5, b4 no value');
  expect(within(rows[1]).getByRole('img', { name: 'Values of the bands of Satellite' })).toBeInTheDocument();
  expect(rows[2]).toHaveTextContent('Terrain height, m812.25');
  expect(within(rows[2]).queryByRole('img')).toBeNull();
});
