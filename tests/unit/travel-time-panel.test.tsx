import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, cleanup, fireEvent, act, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { TravelTimePanel } from '../../src/components/tools/TravelTimePanel';
import { useAgentLayerStore, type AgentLayer } from '../../src/store/agentLayers';
import { useAuthStore } from '../../src/features/auth/store';
import transitIsochrone from './fixtures/transit-isochrone.json';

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

/** a square ring itinera leaves open, in its own [lat, lon] order */
const BOUNDARY = [
  [45.5, -73.6],
  [45.5, -73.5],
  [45.6, -73.5],
  [45.6, -73.6],
];

function pointLayer(id: string, name: string, points: [number, number][]): AgentLayer {
  return {
    id,
    name,
    geojson: {
      type: 'FeatureCollection',
      features: points.map(([lon, lat]) => ({
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: [lon, lat] },
        properties: {},
      })),
    },
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

let fetchMock: ReturnType<typeof vi.fn>;

/** Mantine selects are comboboxes: open the input, then click the option. */
async function pick(select: string, option: string) {
  fireEvent.click(screen.getByRole('combobox', { name: select }));
  fireEvent.click(within(await screen.findByRole('listbox', { name: select })).getByText(option));
}

function clickMap(lng: number, lat: number) {
  act(() => {
    window.dispatchEvent(new CustomEvent('viewtopia:map:click', { detail: { lat, lng } }));
  });
}

async function panel() {
  const view = render(
    <MantineProvider env="test">
      <TravelTimePanel onClose={() => {}} />
    </MantineProvider>,
  );
  await act(async () => {});
  return view;
}

const serviceAreaLayer = () =>
  useAgentLayerStore.getState().layers.find((l) => l.id.startsWith('travel-time-service-area'));
const odLayer = () =>
  useAgentLayerStore.getState().layers.find((l) => l.id.startsWith('travel-time-od-matrix'));

beforeEach(() => {
  useAuthStore.setState({ loggedIn: true, token: 'jwt-abc', user: null, error: null });
  useAgentLayerStore.setState({ layers: [] });
  fetchMock = vi.fn(async () => jsonResponse({ error: 'unexpected call' }, 500));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const urlsAskedFrom = (path: string) =>
  fetchMock.mock.calls.map(([url]) => url as string).filter((url) => url.startsWith(`${path}?`));

describe('TravelTimePanel by transit', () => {
  const TORONTO_FEEDS = {
    timezone: 'America/Toronto',
    load_error: null,
    feeds: [{ file: 'ttc.zip' }],
  };
  const NO_FEEDS = { timezone: null, load_error: null, feeds: [] };

  const answerWith = (feeds: unknown, isochrone: unknown = {}, status = 200) =>
    fetchMock.mockImplementation(async (url: string) =>
      url === '/api/transit/feeds' ? jsonResponse(feeds) : jsonResponse(isochrone, status),
    );

  const profileOptions = async () => {
    fireEvent.click(screen.getByRole('combobox', { name: 'Profile' }));
    return within(await screen.findByRole('listbox', { name: 'Profile' }))
      .getAllByRole('option')
      .map((option) => option.textContent);
  };

  it('has no transit profile while the server has no feed', async () => {
    answerWith(NO_FEEDS);
    await panel();
    expect(await profileOptions()).toEqual(['car', 'bicycle', 'pedestrian', 'truck']);
  });

  it('draws the areas of every band leaving at the time set', async () => {
    answerWith(TORONTO_FEEDS, transitIsochrone);
    await panel();
    await pick('Profile', 'transit');
    fireEvent.change(screen.getByLabelText('Leave at (America/Toronto)'), {
      target: { value: '2026-12-22T08:30' },
    });
    fireEvent.click(screen.getByText('Set centre'));
    clickMap(7.4197, 43.7311);
    fireEvent.change(screen.getByTestId('travel-time-bands'), { target: { value: '15, 30' } });
    await act(async () => {
      fireEvent.click(screen.getByText('Draw service area'));
    });

    expect(urlsAskedFrom('/api/transit/isochrone')).toEqual([
      '/api/transit/isochrone?lat=43.7311&lon=7.4197&departure=2026-12-22T08%3A30&max_seconds=900',
      '/api/transit/isochrone?lat=43.7311&lon=7.4197&departure=2026-12-22T08%3A30&max_seconds=1800',
    ]);
    expect(urlsAskedFrom('/api/isochrone')).toEqual([]);
    expect(serviceAreaLayer()?.name).toBe('Service area (transit, leaving 2026-12-22 08:30)');
    const features = serviceAreaLayer()?.geojson.features ?? [];
    expect(features.map((feature) => feature.properties?.minutes)).toEqual([30, 15]);
    const { type, coordinates } = features[0].geometry as GeoJSON.MultiPolygon;
    expect(type).toBe('MultiPolygon');
    expect(coordinates).toHaveLength(transitIsochrone.areas.length);
    const [lat, lon] = transitIsochrone.areas[0][0][0];
    expect(coordinates[0][0][0]).toEqual([lon, lat]);
  });

  it('shows why the feeds are not usable and cannot draw', async () => {
    answerWith({ ...NO_FEEDS, load_error: 'ttc.zip: trips.txt is missing' });
    await panel();
    fireEvent.click(screen.getByText('Set centre'));
    clickMap(7.4197, 43.7311);
    await pick('Profile', 'transit');
    await act(async () => {});

    expect(screen.getByText('ttc.zip: trips.txt is missing')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Draw service area' })).toBeDisabled();
  });

  it('keeps the matrix on the road profiles', async () => {
    answerWith(TORONTO_FEEDS);
    await panel();
    await pick('Profile', 'transit');
    fireEvent.click(screen.getByText('OD matrix'));

    expect(screen.getByRole('combobox', { name: 'Profile' })).toHaveValue('car');
    expect(await profileOptions()).toEqual(['car', 'bicycle', 'pedestrian', 'truck']);
  });
});

describe('TravelTimePanel service areas', () => {
  it('draws one polygon per band from a map-picked centre', async () => {
    await panel();
    fireEvent.click(screen.getByText('Set centre'));
    clickMap(-73.55, 45.55);
    expect(screen.getByTestId('travel-time-centre')).toHaveTextContent('45.55000, -73.55000');

    fireEvent.change(screen.getByTestId('travel-time-bands'), { target: { value: '5, 10' } });
    fetchMock.mockImplementation(async () =>
      jsonResponse({ reachable_nodes: 42, boundary: BOUNDARY }),
    );
    await act(async () => {
      fireEvent.click(screen.getByText('Draw service area'));
    });

    expect(urlsAskedFrom('/api/isochrone')).toEqual([
      '/api/isochrone?lat=45.55&lon=-73.55&max_seconds=300&profile=car',
      '/api/isochrone?lat=45.55&lon=-73.55&max_seconds=600&profile=car',
    ]);
    const [, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer jwt-abc');

    const features = serviceAreaLayer()?.geojson.features ?? [];
    expect(features).toHaveLength(2);
    // widest band first, so the narrower one draws on top of it
    expect(features.map((f) => f.properties?.minutes)).toEqual([10, 5]);
    // itinera leaves the ring open, a polygon ring has to close
    const ring = (features[0].geometry as GeoJSON.Polygon).coordinates[0];
    expect(ring).toHaveLength(BOUNDARY.length + 1);
    expect(ring[0]).toEqual([-73.6, 45.5]);
    expect(ring[ring.length - 1]).toEqual(ring[0]);
    expect(screen.getByTestId('travel-time-area-result')).toHaveTextContent('5 min · 42 nodes');
  });

  it('leaves the bands of another member of a live map alone', async () => {
    fetchMock.mockImplementation(async () => jsonResponse({ reachable_nodes: 42, boundary: BOUNDARY }));
    const drawBands = async () => {
      await panel();
      fireEvent.click(screen.getByText('Set centre'));
      clickMap(-73.55, 45.55);
      await act(async () => {
        fireEvent.click(screen.getByText('Draw service area'));
      });
    };
    await drawBands();
    const [theirs] = useAgentLayerStore.getState().layers;
    cleanup();
    useAgentLayerStore.getState().addLayer(theirs);

    await drawBands();
    expect(useAgentLayerStore.getState().layers).toHaveLength(2);

    cleanup();
    expect(useAgentLayerStore.getState().layers).toEqual([theirs]);
  });

  it("shows itinera's message and draws nothing when every band fails", async () => {
    await panel();
    fireEvent.click(screen.getByText('Set centre'));
    clickMap(-73.55, 45.55);
    fireEvent.change(screen.getByTestId('travel-time-bands'), { target: { value: '5' } });

    fetchMock.mockImplementation(async () => jsonResponse({ error: 'graph is empty' }, 400));
    await act(async () => {
      fireEvent.click(screen.getByText('Draw service area'));
    });

    expect(screen.getByTestId('travel-time-area-error')).toHaveTextContent('graph is empty');
    expect(serviceAreaLayer()).toBeUndefined();
  });

  it('keeps the bands that worked and names how many did not', async () => {
    await panel();
    fireEvent.click(screen.getByText('Set centre'));
    clickMap(-73.55, 45.55);
    fireEvent.change(screen.getByTestId('travel-time-bands'), { target: { value: '5, 10' } });

    fetchMock
      .mockImplementationOnce(async () => jsonResponse({ reachable_nodes: 3, boundary: BOUNDARY }))
      .mockImplementationOnce(async () => jsonResponse({ error: 'no node found' }, 400));
    await act(async () => {
      fireEvent.click(screen.getByText('Draw service area'));
    });

    expect(screen.getByTestId('travel-time-area-error')).toHaveTextContent('1 of 2 bands');
    expect(serviceAreaLayer()?.geojson.features).toHaveLength(1);
  });
});

describe('TravelTimePanel OD matrix', () => {
  beforeEach(() => {
    useAgentLayerStore.setState({
      layers: [
        pointLayer('depots', 'Depots', [
          [-73.6, 45.5],
          [-73.55, 45.52],
        ]),
        pointLayer('shops', 'Shops', [[-73.5, 45.6]]),
      ],
    });
  });

  async function odPanel() {
    const view = await panel();
    fireEvent.click(screen.getByText('OD matrix'));
    await pick('Origins', 'Depots (2)');
    await pick('Destinations', 'Shops (1)');
    return view;
  }

  it('posts the picked layers as points and draws a line per routed pair', async () => {
    await odPanel();
    fetchMock.mockImplementation(async () =>
      jsonResponse({
        entries: [
          { origin_index: 0, destination_index: 0, duration_s: 600 },
          { origin_index: 1, destination_index: 0, duration_s: 330 },
        ],
      }),
    );
    await act(async () => {
      fireEvent.click(screen.getByText('Build matrix'));
    });

    const [url, init] = fetchMock.mock.calls.at(-1) as [string, RequestInit];
    expect(url).toBe('/api/network/od-matrix');
    expect(init.method).toBe('POST');
    expect(new Headers(init.headers).get('Authorization')).toBe('Bearer jwt-abc');
    expect(JSON.parse(init.body as string)).toEqual({
      origins: [
        { lat: 45.5, lon: -73.6 },
        { lat: 45.52, lon: -73.55 },
      ],
      destinations: [{ lat: 45.6, lon: -73.5 }],
      profile: 'car',
    });

    expect(screen.getByTestId('travel-time-matrix')).toHaveTextContent('10.0');
    expect(screen.getByTestId('travel-time-matrix')).toHaveTextContent('5.5');

    const features = odLayer()?.geojson.features ?? [];
    expect(features).toHaveLength(2);
    expect((features[0].geometry as GeoJSON.LineString).coordinates).toEqual([
      [-73.6, 45.5],
      [-73.5, 45.6],
    ]);
    expect(features[0].properties?.duration_s).toBe(600);
  });

  it('leaves a pair itinera could not route blank rather than inventing one', async () => {
    await odPanel();
    fetchMock.mockImplementation(async () =>
      jsonResponse({
        entries: [
          { origin_index: 1, destination_index: 0, duration_s: 330 },
        ],
      }),
    );
    await act(async () => {
      fireEvent.click(screen.getByText('Build matrix'));
    });

    const rows = within(screen.getByTestId('travel-time-matrix')).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('—');
    expect(rows[2]).toHaveTextContent('5.5');
    expect(odLayer()?.geojson.features).toHaveLength(1);
  });

  it("shows itinera's own limit message on a refused matrix", async () => {
    await odPanel();
    fetchMock.mockImplementation(async () =>
      jsonResponse({ error: 'origins has 150 points, max 100' }, 400),
    );
    await act(async () => {
      fireEvent.click(screen.getByText('Build matrix'));
    });

    expect(screen.getByTestId('travel-time-matrix-error')).toHaveTextContent(
      'origins has 150 points, max 100',
    );
    expect(screen.queryByTestId('travel-time-matrix')).not.toBeInTheDocument();
    expect(odLayer()).toBeUndefined();
  });

  it('says so when the graph could route nothing at all', async () => {
    await odPanel();
    fetchMock.mockImplementation(async () => jsonResponse({ entries: [] }));
    await act(async () => {
      fireEvent.click(screen.getByText('Build matrix'));
    });

    expect(screen.getByTestId('travel-time-matrix-error')).toHaveTextContent(
      'no pair could be routed',
    );
    expect(odLayer()).toBeUndefined();
  });

  it('takes its layers off the map when the panel closes', async () => {
    const view = await odPanel();
    fetchMock.mockImplementation(async () =>
      jsonResponse({
        entries: [
          { origin_index: 0, destination_index: 0, duration_s: 600 },
        ],
      }),
    );
    await act(async () => {
      fireEvent.click(screen.getByText('Build matrix'));
    });
    expect(odLayer()).toBeDefined();

    view.unmount();
    expect(odLayer()).toBeUndefined();
  });
});
