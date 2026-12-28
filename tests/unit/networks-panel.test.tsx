import '@testing-library/jest-dom/vitest';
import { MantineProvider } from '@mantine/core';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../src/features/auth/store';
import { NetworksPanel } from '../../src/features/lineNetworks/NetworksPanel';
import { wkbHexToGeojson } from '../../src/lib/wkb';
import { useProjectsStore } from '../../src/projects/projectsStore';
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

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

interface Body {
  name: string;
  geometry_type: string;
  lng: number;
  lat: number;
  geometry_wkb_hex: string;
  attribution: string;
  operations: { feature_id: string; geometry_wkb_hex: string; properties: Record<string, unknown> }[];
}

/** The ptolemy requests the panel uses, for one user's datasets. */
function fakePtolemy() {
  const datasets: Record<string, unknown>[] = [];
  const features: Body['operations'] = [];
  const junctions: { id: string; geometry: GeoJSON.Point }[] = [];
  const edges: Record<string, unknown>[] = [];
  const networks: Record<string, unknown>[] = [];
  const routes: { id: string; name: string; total_length: number; geometry: GeoJSON.Geometry }[] = [];
  const requests: { method: string; path: string; body: Body }[] = [];
  let attribution: string | null = null;
  let refuseEdgesAfter = Number.POSITIVE_INFINITY;

  const answer = async (url: string, init?: RequestInit) => {
    const [path] = url.replace('/api/v1', '').split('?');
    const method = init?.method ?? 'GET';
    const body = init?.body ? (JSON.parse(String(init.body)) as Body) : ({} as Body);
    requests.push({ method, path, body });
    const resource = path.split('/').at(-1);
    if (url.startsWith('/api/network/closest-facility')) {
      return json({ assignments: [{ demand_index: 0, facility_index: 1, duration_s: 330 }], unreachable: 1 });
    }
    if (path === '/datasets') {
      if (method === 'GET') return json(datasets);
      const dataset = { id: `d-${datasets.length + 1}`, name: body.name, geometry_type: 'line_string' };
      datasets.push(dataset);
      return json(dataset, 201);
    }
    if (resource === 'metadata') {
      if (method === 'PUT') attribution = body.attribution;
      return json({ attribution });
    }
    if (resource === 'project') return json({ dataset_id: 'd-1', project_id: 'p-1' });
    if (resource === 'branches') return method === 'GET' ? json([{ id: 'b-1', name: 'main' }]) : json({ id: 'b-1' });
    if (resource === 'commit') {
      features.push(...body.operations);
      return json({}, 201);
    }
    if (resource === 'features') {
      return json({
        features: features.map(({ feature_id, geometry_wkb_hex, properties }) => ({
          id: feature_id,
          geometry_wkb: [...Buffer.from(geometry_wkb_hex, 'hex')],
          properties,
        })),
      });
    }
    if (resource === 'networks') {
      if (method === 'POST') networks.push({ id: 'n-1', name: body.name });
      return json(method === 'POST' ? networks[0] : networks);
    }
    if (resource === 'junctions') {
      if (method === 'GET') return json(junctions);
      const junction = {
        id: `j-${junctions.length + 1}`,
        geometry: { type: 'Point' as const, coordinates: [body.lng, body.lat] },
      };
      junctions.push(junction);
      return json(junction, 201);
    }
    if (resource === 'edges') {
      if (method === 'GET') return json(edges);
      if (edges.length >= refuseEdgesAfter) return json({ error: 'internal error' }, 500);
      edges.push({ ...body, enabled: true });
      return new Response(null, { status: 201 });
    }
    if (resource === 'routes') {
      if (method === 'GET') return json(routes);
      const geometry = wkbHexToGeojson(body.geometry_wkb_hex);
      routes.push({ id: `r-${routes.length + 1}`, name: body.name, total_length: 333.96, geometry });
      return json({ id: 'r-1' }, 201);
    }
    if (resource === 'locate') return json({ measure: 111.3195 });
    if (resource === 'subline') return json({ type: 'LineString', coordinates: [[0.001, 0], [0.002, 0]] });
    return json({ error: `no fixture for ${method} ${path}` }, 404);
  };
  return {
    answer,
    datasets,
    features,
    edges,
    routes,
    requests,
    refuseEdgesAfter: (count: number) => {
      refuseEdgesAfter = count;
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
    <MantineProvider>
      <NetworksPanel onClose={() => {}} />
    </MantineProvider>,
  );
  await act(async () => {});
}

const shownPanel = () => within(screen.getByRole('tabpanel'));

async function pick(select: string, option: string) {
  fireEvent.click(shownPanel().getByRole('textbox', { name: select }));
  // the dataset list is fetched when it opens
  const choice = await within(screen.getByRole('listbox', { name: select })).findByText(option);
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
    expect(ptolemy.features).toHaveLength(4);
    expect(ptolemy.edges).toHaveLength(4);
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

    expect(ptolemy.requests).toContainEqual({
      method: 'PUT',
      path: '/datasets/d-1/project',
      body: { project_id: 'p-1' },
    });
  });

  it('says how many lines are missing when saving stopped early', async () => {
    addLayer('Mains', MAINS);
    ptolemy.refuseEdgesAfter(2);
    await openPanel();
    await saveMains();
    expect(shownPanel().getByText(/internal error/)).toBeInTheDocument();

    await pick('Network', 'Mains network');
    expect(shownPanel().getByText(/^2 lines of the dataset are not in the network/)).toBeInTheDocument();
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
