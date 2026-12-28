import '@testing-library/jest-dom/vitest';
import { MantineProvider } from '@mantine/core';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listViewerLayers } from '../../src/actions/layerIndex';
import { TrackImportPanel } from '../../src/components/tools/TrackImportPanel';
import { serializeProject } from '../../src/features/project/projectFile';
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

const ANSWER = {
  distance_m: 1834.5,
  mean_distance_from_road_m: 4.26,
  points_without_road: 2,
  gap_count: 1,
  roads: [
    { name: 'King Street', road_class: 'primary', distance_m: 1500, lines: [[[43.6, -79.4], [43.6, -79.38]]] },
    { name: null, road_class: 'service', distance_m: 334.5, lines: [[[43.6, -79.38], [43.603, -79.38]]] },
  ],
};

const fetchMock = vi.fn();
const layers = () => useAgentLayerStore.getState().layers;

async function importTrack() {
  render(
    <MantineProvider>
      <TrackImportPanel onClose={() => {}} />
    </MantineProvider>,
  );
  const file = new File(['lat,lon\n43.60000049,-79.4\n43.603,-79.38'], 'van.csv');
  await act(async () => {
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } });
  });
}

async function putOnRoads() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Put on roads' }));
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response(JSON.stringify(ANSWER)));
  vi.stubGlobal('fetch', fetchMock);
  useAgentLayerStore.setState({ layers: [] });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('a track put on roads', () => {
  it('lists the kilometres of each road and draws them', async () => {
    await importTrack();
    await putOnRoads();

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/match');
    expect(JSON.parse(init.body)).toEqual({
      trace: [{ lat: 43.6, lon: -79.4 }, { lat: 43.603, lon: -79.38 }],
      profile: 'car',
    });
    const result = screen.getByTestId('track-roads');
    expect(result).toHaveTextContent('Driven on roads1.835 km');
    expect(result).toHaveTextContent('King Street1.500');
    expect(result).toHaveTextContent('Unnamed (service)0.335');
    expect(result).toHaveTextContent('Gaps, not in the kilometres1');
    expect(result).toHaveTextContent('Points without a road within 50 m2');
    expect(layers()[0].geojson.features[0]).toEqual({
      type: 'Feature',
      geometry: { type: 'MultiLineString', coordinates: [[[-79.4, 43.6], [-79.38, 43.6]]] },
      properties: { road: 'King Street', km: 1.5 },
    });
  });

  it('is left out of saved projects and of what the chat model reads', async () => {
    useAgentLayerStore.getState().addLayer({
      id: 'other',
      name: 'Other',
      geojson: {
        type: 'FeatureCollection',
        features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: {} }],
      },
    });
    await importTrack();
    await putOnRoads();

    expect(layers().map(({ name }) => name)).toEqual(['Other', 'Roads of van.csv', 'Track van.csv']);
    expect(serializeProject('p').agentLayers.map(({ name }) => name)).toEqual(['Other']);
    expect(listViewerLayers().map(({ name }) => name)).toEqual(['Other']);
  });

  it('leaves the map with its track', async () => {
    await importTrack();
    await putOnRoads();
    fireEvent.click(screen.getByRole('button', { name: 'Remove track' }));
    expect(layers()).toEqual([]);
  });

  it('shows why the server refused it', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: 'trace has 20001 points, max 20000' }), { status: 400 }),
    );
    await importTrack();
    await putOnRoads();
    expect(screen.getByText('trace has 20001 points, max 20000')).toBeInTheDocument();
    expect(layers()).toEqual([]);
  });
});
