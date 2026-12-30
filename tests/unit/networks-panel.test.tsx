import '@testing-library/jest-dom/vitest';
import { MantineProvider } from '@mantine/core';
import { ModalsProvider } from '@mantine/modals';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../src/features/auth/store';
import { NetworksPanel } from '../../src/features/lineNetworks/NetworksPanel';
import { wkbHexToGeojson } from '../../src/lib/wkb';
import { useProjectsStore } from '../../src/projects/projectsStore';
import { useAgentLayerStore } from '../../src/store/agentLayers';

window.matchMedia = vi.fn().mockImplementation((query: string) => ({
  matches: query === '(prefers-reduced-motion: reduce)',
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.scrollIntoView = vi.fn();

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

interface SaveBody {
  dataset: { name: string; attribution?: string; project_id: string | null };
  junctions: GeoJSON.Position[];
  edges: { from: number; to: number; geometry_wkb_hex: string; properties: Record<string, unknown> }[];
  roads: { name: string; geometry_wkb_hex: string }[];
}

function fakePtolemy() {
  const datasets: Record<string, unknown>[] = [];
  const branches = [{ id: 'b-1', name: 'main' }];
  const requests: { method: string; path: string }[] = [];
  let saved: Partial<SaveBody> = {};
  let refusal: Response | null = null;

  const answer = async (url: string, init?: RequestInit) => {
    const [path] = url.replace('/api/v1', '').split('?');
    const method = init?.method ?? 'GET';
    requests.push({ method, path });
    const resource = path.split('/').at(-1);
    if (url.startsWith('/api/network/closest-facility')) {
      return json({ assignments: [{ demand_index: 0, facility_index: 1, duration_s: 330 }], unreachable: 1 });
    }
    if (method !== 'GET' && refusal) return refusal;
    if (method === 'DELETE') {
      datasets.splice(datasets.findIndex(({ id }) => id === resource), 1);
      return new Response(null, { status: 204 });
    }
    if (path === '/datasets/network' || path === '/datasets/roads') {
      saved = JSON.parse(String(init!.body)) as SaveBody;
      const dataset = {
        id: `d-${datasets.length + 1}`,
        name: saved.dataset!.name,
        geometry_type: 'line_string',
        project_id: saved.dataset!.project_id,
        created_by: 'viewtopia',
      };
      datasets.push(dataset);
      return json(dataset, 201);
    }
    if (path === '/datasets') return json(datasets);
    if (resource === 'metadata') return json({ attribution: saved.dataset?.attribution ?? null });
    if (resource === 'branches') return json(branches);
    if (resource === 'features') {
      return json({
        features: saved.edges!.map(({ geometry_wkb_hex, properties }, index) => ({
          id: `f-${index}`,
          geometry_wkb: [...Buffer.from(geometry_wkb_hex, 'hex')],
          properties,
        })),
      });
    }
    if (resource === 'networks') return json(saved.edges ? [{ id: 'n-1', name: 'network' }] : []);
    if (resource === 'junctions') {
      return json(
        saved.junctions!.map((coordinates, index) => ({ id: `j-${index}`, geometry: { type: 'Point', coordinates } })),
      );
    }
    if (resource === 'edges') {
      return json(
        saved.edges!.map(({ from, to }, index) => ({
          feature_id: `f-${index}`,
          from_junction: `j-${from}`,
          to_junction: `j-${to}`,
          enabled: true,
        })),
      );
    }
    if (resource === 'routes') {
      return json(
        saved.roads!.map(({ name, geometry_wkb_hex }, index) => ({
          id: `r-${index}`,
          name,
          total_length: 333.96,
          geometry: wkbHexToGeojson(geometry_wkb_hex),
        })),
      );
    }
    if (resource === 'locate') return json({ measure: 111.3195 });
    if (resource === 'subline') return json({ type: 'LineString', coordinates: [[0.001, 0], [0.002, 0]] });
    return json({ error: `no fixture for ${method} ${path}` }, 404);
  };
  return {
    answer,
    datasets,
    branches,
    requests,
    saved: () => saved,
    refuseWrites: (response: Response) => {
      refusal = response;
    },
  };
}

let ptolemy: ReturnType<typeof fakePtolemy>;

const line = (name: string, coordinates: GeoJSON.Position[]): GeoJSON.Feature => ({
  type: 'Feature',
  geometry: { type: 'LineString', coordinates },
  properties: { name },
});
const place = (name: string, coordinates: GeoJSON.Position): GeoJSON.Feature => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates },
  properties: { name },
});

function addLayer(name: string, features: GeoJSON.Feature[], attribution?: string) {
  useAgentLayerStore
    .getState()
    .addLayer({ id: name, name, geojson: { type: 'FeatureCollection', features }, attribution });
}

const MAINS = [
  line('main', [[0, 0], [0.002, 0]]),
  line('feeder', [[0.001, 0.001], [0.001, 0]]),
  line('outlet', [[0.002, 0], [0.003, 0]]),
];

const layerNamed = (name: string) =>
  useAgentLayerStore.getState().layers.find((layer) => layer.name === name);

async function openPanel() {
  render(
    // mantine transitions start no timers only with reduced motion on, env="test" still starts them
    <MantineProvider env="test" theme={{ respectReducedMotion: true }}>
      <ModalsProvider>
        <NetworksPanel onClose={() => {}} />
      </ModalsProvider>
    </MantineProvider>,
  );
  await act(async () => {});
}

const shownPanel = () => within(screen.getByRole('tabpanel'));

async function pick(select: string, option: string) {
  fireEvent.click(shownPanel().getByRole('combobox', { name: select }));
  // the dataset list is fetched when it opens
  const choice = await within(await screen.findByRole('listbox', { name: select })).findByText(option);
  await act(async () => {
    fireEvent.click(choice);
  });
}

async function press(name: string) {
  await act(async () => {
    fireEvent.click(shownPanel().getByRole('button', { name }));
  });
}

function clickMap(lng: number, lat: number) {
  act(() => {
    window.dispatchEvent(new CustomEvent('viewtopia:map:click', { detail: { lat, lng } }));
  });
}

async function saveMains() {
  await press('New network from a layer');
  await pick('Line layer', 'Mains');
  await press('Save network');
}

beforeEach(() => {
  ptolemy = fakePtolemy();
  useAuthStore.setState({ loggedIn: true, token: 'jwt-abc', user: null, error: null });
  useProjectsStore.setState({ items: [], activeProjectId: null });
  useAgentLayerStore.setState({ layers: [] });
  vi.stubGlobal('fetch', vi.fn(ptolemy.answer));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Networks panel, network', () => {
  it('saves a layer as a network and traces it from a click', async () => {
    addLayer('Mains', MAINS, 'City of Example');
    await openPanel();
    await saveMains();

    await waitFor(() => expect(screen.getByTestId('network-size')).toHaveTextContent('4 lines, 5 junctions'));
    expect(ptolemy.requests.filter(({ method }) => method !== 'GET')).toEqual([
      { method: 'POST', path: '/datasets/network' },
    ]);
    expect(layerNamed('Mains network')?.datasetIds).toEqual(['d-1']);
    expect(layerNamed('Mains network')?.attribution).toBe('City of Example');

    await press('Start');
    clickMap(0.001, 0.0011);
    await press('Calculate');

    const result = screen.getByTestId('network-result');
    expect(result).toHaveTextContent('Length333.2 m');
    expect(result).toHaveTextContent('Lines3');
    expect(result).toHaveTextContent('From the point to the nearest junction11.1 m');
    const traced = layerNamed('Trace downstream')!;
    expect(traced.datasetIds).toEqual(['d-1']);
    expect(traced.geojson.features.map(({ properties }) => properties!.name).sort()).toEqual([
      'Start',
      'feeder',
      'main',
      'outlet',
    ]);
  });

  it('adds the lines to the open project', async () => {
    useProjectsStore.setState({
      items: [{ id: 'p-1', name: 'Water', role: 'editor' } as never],
      activeProjectId: 'p-1',
    });
    addLayer('Mains', MAINS);
    await openPanel();
    await saveMains();

    expect(ptolemy.saved().dataset?.project_id).toBe('p-1');
  });

  it('reports a save that ptolemy refuses and sends nothing after it', async () => {
    addLayer('Mains', MAINS);
    ptolemy.refuseWrites(json({ error: 'viewtopia already created a dataset named "Mains network"' }, 409));
    await openPanel();
    await saveMains();

    expect(shownPanel().getByText(/already created a dataset named/)).toBeInTheDocument();
    expect(ptolemy.requests.at(-1)).toEqual({ method: 'POST', path: '/datasets/network' });
    expect(shownPanel().queryByTestId('network-size')).toBeNull();
  });

  it('deletes a network after a confirmation that lists what goes', async () => {
    useProjectsStore.setState({
      items: [{ id: 'p-1', name: 'Water', role: 'editor' } as never],
      activeProjectId: 'p-1',
    });
    addLayer('Mains', MAINS);
    await openPanel();
    await saveMains();
    ptolemy.branches.push({ id: 'b-2', name: 'new pump' });
    await press('Delete Mains network');

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Delete "Mains network"?');
    expect(dialog).toHaveTextContent('This deletes 4 lines and 5 junctions, and everything else');
    expect(dialog).toHaveTextContent('Its scenarios are deleted too: new pump.');
    expect(dialog).toHaveTextContent('Everyone in Water loses it.');
    expect(ptolemy.datasets).toHaveLength(1);

    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    });
    expect(ptolemy.requests).toContainEqual({ method: 'DELETE', path: '/datasets/d-1' });
    expect(layerNamed('Mains network')).toBeUndefined();
    expect(layerNamed('Mains')).toBeDefined();
    expect(shownPanel().queryByTestId('network-size')).toBeNull();
  });

  it('keeps a network on the map when ptolemy refuses to delete it', async () => {
    addLayer('Mains', MAINS);
    await openPanel();
    await saveMains();
    ptolemy.refuseWrites(json({ error: 'deleting dataset d-1 needs an admin grant on it' }, 403));
    await press('Delete Mains network');
    await act(async () => {
      fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }));
    });

    expect(shownPanel().getByText(/needs an admin grant on it/)).toBeInTheDocument();
    expect(layerNamed('Mains network')).toBeDefined();
    expect(shownPanel().getByTestId('network-size')).toBeInTheDocument();
  });

  it('offers no delete button for a network of someone else', async () => {
    addLayer('Mains', MAINS);
    await openPanel();
    await saveMains();
    ptolemy.datasets.push({ ...ptolemy.datasets[0], id: 'd-9', name: 'Mains of Bob', created_by: 'bob' });
    await pick('Network', 'Mains of Bob');

    expect(layerNamed('Mains of Bob')).toBeDefined();
    expect(shownPanel().queryByRole('button', { name: /^Delete/ })).toBeNull();
  });

  it('reports a network that ptolemy refuses to show', async () => {
    ptolemy.datasets.push({ id: 'd-9', name: 'Other', geometry_type: 'line_string' });
    await openPanel();
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: 'no access' }, 403)));
    await pick('Network', 'Other');

    expect(shownPanel().getAllByText(/failed with 403/).length).toBeGreaterThan(0);
    expect(useAgentLayerStore.getState().layers).toEqual([]);
  });

  it('asks a visitor to sign in before saving', async () => {
    useAuthStore.setState({ loggedIn: false, token: null });
    await openPanel();
    await press('New network from a layer');
    expect(shownPanel().getByText('Sign in to save lines.')).toBeInTheDocument();
    expect(shownPanel().queryByRole('button', { name: 'Save network' })).toBeNull();
  });
});

describe('Networks panel, road position', () => {
  async function openRoad() {
    addLayer('Highway', [line('A1', [[0, 0], [0.003, 0]])]);
    await openPanel();
    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'Road position' }));
    });
    await press('New roads from a layer');
    await pick('Line layer', 'Highway');
    await press('Save roads');
    await waitFor(() => expect(shownPanel().getByRole('button', { name: 'Point' })).toBeInTheDocument());
  }

  it('gives the km of a click and its distance from the road', async () => {
    await openRoad();
    await press('Point');
    clickMap(0.001, 0.0001);
    await press('Find km of points');

    const result = screen.getByTestId('road-result');
    expect(within(result).getByText('0.111')).toBeInTheDocument();
    expect(within(result).getByText('11.1 m')).toBeInTheDocument();
    const [position] = layerNamed('Points on Highway')!.geojson.features;
    expect((position.geometry as GeoJSON.Point).coordinates[0]).toBeCloseTo(0.001, 7);
  });

  it('draws typed km and refuses km past the end of the road', async () => {
    await openRoad();
    const type = (value: string) =>
      fireEvent.change(shownPanel().getByLabelText('Km or km ranges, one per line'), { target: { value } });
    type('0.111-0.222, cracks\n0.2');
    await press('Show km on the map');

    expect(layerNamed('Km on Highway')!.geojson.features.map(({ geometry }) => geometry.type)).toEqual([
      'LineString',
      'Point',
    ]);
    expect(within(screen.getByTestId('road-result')).getByText('0.111 to 0.222')).toBeInTheDocument();

    type('0.5');
    await press('Show km on the map');
    expect(shownPanel().getByText(/ends at km 0.334, before km 0.5/)).toBeInTheDocument();
  });
});

describe('Networks panel, nearest facility', () => {
  it('lists the nearest facility of each point and counts the rest', async () => {
    addLayer('Schools', [place('North', [0, 1]), place('South', [0, 0])]);
    addLayer('Clinics', [place('A', [1, 1]), place('B', [2, 2])]);
    await openPanel();
    await act(async () => {
      fireEvent.click(screen.getByRole('tab', { name: 'Nearest facility' }));
    });
    await pick('Or from the points of', 'Schools (2)');
    await pick('Facilities', 'Clinics (2)');
    await press('Find nearest');

    const result = screen.getByTestId('facility-result');
    expect(within(result).getByText('B')).toBeInTheDocument();
    expect(within(result).getByText('5.5')).toBeInTheDocument();
    expect(result).toHaveTextContent('1 points reach no facility by road.');
    expect(layerNamed('Nearest facility')!.geojson.features[0].geometry).toEqual({
      type: 'LineString',
      coordinates: [[0, 1], [2, 2]],
    });
  });
});
