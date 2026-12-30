import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { BoundingSphere, Cartesian3, type Cesium3DTileset, type Viewer } from 'cesium';
import {
  openCombinedModel,
  type CombinedModel,
  type ListedCombinedModel,
} from '../../src/features/combinedModels/combinedModelsApi';
import { useAuthStore } from '../../src/features/auth/store';
import { ElementPanel } from '../../src/features/elements/ElementPanel';
import { elementSetsOf, useElementStore } from '../../src/features/elements/store';
import { useAppStore } from '../../src/store/app';
import { useTiles3dLayerStore } from '../../src/store/tiles3dLayers';
import { setActiveCesiumViewer } from '../../src/viewer/registry';
import { fetchWithCombinedModels } from './stubs/combinedModelsFetch';
import { FakeElementServer, type ElementServerRequest } from './stubs/fakeElementServer';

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

const layerOf = (id: string, name: string) => ({
  id,
  name,
  url: `/tiles/v1/assets/${id}/tileset.json?tile_key=key-${id}`,
  visible: true,
});
const WALLS = layerOf('walls', 'walls.ifc');
const PIPES = layerOf('pipes', 'pipes.ifc');
const OLD_PIPES = layerOf('old-pipes', 'pipes.ifc');
const LOCATION = { center: { longitude: 8, latitude: 50, height: 2 }, radius: 2 };
const OFFICE: CombinedModel = {
  id: 'office',
  name: 'Office',
  isShared: false,
  models: [
    { baseAssetId: 'walls', newest: { id: 'walls', name: 'walls.ifc', tileKey: 'key-walls' }, otherVersionIds: [] },
    {
      baseAssetId: 'old-pipes',
      newest: { id: 'pipes', name: 'pipes.ifc', tileKey: 'key-pipes' },
      otherVersionIds: ['old-pipes'],
    },
    { baseAssetId: 'beams', newest: null, otherVersionIds: [] },
  ],
};

// both files use the id "shared", as two exports of one project can
function answerModel({ url, path }: ElementServerRequest) {
  const [, , , asset, ...rest] = path.split('/');
  const label = asset === 'walls' ? 'Wall' : 'Pipe';
  const route = rest.join('/');
  const row = { id: 'shared', label, ifcClass: `Ifc${label}`, storey: null, location: LOCATION };
  if (route === 'tree/children') {
    const nodes = [{ kind: 'element', key: 'shared', label, hasChildren: false, id: 'shared', ifcClass: `Ifc${label}` }];
    return { body: { nodes } };
  }
  if (route === 'elements/search') {
    const found = label.toLowerCase().includes((url.searchParams.get('search') ?? '').toLowerCase());
    const item = { id: 'shared', location: LOCATION, properties: { className: row.ifcClass, userLabel: label } };
    return { body: { items: found ? [item] : [] } };
  }
  if (route === 'elements') return { body: { items: [row], total: 1 } };
  if (route === 'elements/source') return { body: { convertedFrom: null, viewpoints: [] } };
  if (route === 'elements/shared') return { body: { ...row, parentId: null, properties: {} } };
  return { body: { total: 0, aggregations: [], groups: [] } };
}

const writes = vi.fn();
const selectedIn = (layerId: string) => [...elementSetsOf(useElementStore.getState(), layerId).selected];
const hiddenIn = (layerId: string) => [...elementSetsOf(useElementStore.getState(), layerId).hidden];
const branch = (layerId: string) => within(screen.getByTestId(`model-branch-${layerId}`));

function sessionToken(role: string): string {
  return `h.${btoa(JSON.stringify({ sub: 'user', role }))}.s`;
}

async function renderPanel() {
  render(
    <MantineProvider env="test">
      <ElementPanel onClose={() => {}} />
    </MantineProvider>,
  );
  await act(async () => {});
}

beforeEach(() => {
  const server = new FakeElementServer();
  server.answer = answerModel;
  server.install();
  writes.mockReset();
  writes.mockResolvedValue({ ok: true, status: 204, json: async () => [] });
  vi.stubGlobal('fetch', fetchWithCombinedModels([OFFICE], writes));
  setActiveCesiumViewer(null);
  useAuthStore.setState({ token: sessionToken('editor'), loggedIn: true });
  useAppStore.setState({ renderer: 'cesium', activeTab: 'globe', activePanel: 'modelElements' });
  useElementStore.setState(useElementStore.getInitialState(), true);
  useTiles3dLayerStore.setState({ layers: [WALLS, PIPES], loaded: {} });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('opening a combined model', () => {
  it('puts the newest version of each model on the map in place of an older one', async () => {
    useTiles3dLayerStore.setState({ layers: [OLD_PIPES, { ...WALLS, visible: false }] });
    await openCombinedModel(OFFICE);
    expect(useTiles3dLayerStore.getState().layers).toEqual([WALLS, PIPES]);
    expect(useElementStore.getState().showsAllModels).toBe(true);
  });

  it('says how many of its models have no tiled version', async () => {
    await renderPanel();
    fireEvent.click(await screen.findByRole('combobox', { name: 'Combined model' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Office' }));
    expect(await screen.findByTestId('combined-model-incomplete')).toHaveTextContent('1 of its 3 models');
    expect(await screen.findByTestId('all-models')).toBeInTheDocument();
  });
});

describe('models of one building that lie apart', () => {
  it('names the models that touch no other', async () => {
    const at = (x: number) =>
      ({ boundingSphere: new BoundingSphere(new Cartesian3(x, 0, 0), 30) }) as unknown as Cesium3DTileset;
    const camera = { flyToBoundingSphere: vi.fn() };
    setActiveCesiumViewer({ isDestroyed: () => false, camera } as unknown as Viewer);
    useTiles3dLayerStore.setState({ loaded: { walls: at(0), pipes: at(520) } });
    expect((await openCombinedModel(OFFICE)).detachedNames).toEqual(['walls.ifc', 'pipes.ifc']);
    useTiles3dLayerStore.setState({ loaded: { walls: at(0), pipes: at(10) } });
    expect((await openCombinedModel(OFFICE)).detachedNames).toEqual([]);
  });
});

describe('all models in one panel', () => {
  it('selects and hides an element id in the model it was chosen in', async () => {
    useElementStore.getState().setShowsAllModels(true);
    await renderPanel();
    fireEvent.click(branch('walls').getByRole('button', { name: 'Expand walls.ifc' }));
    fireEvent.click(await branch('walls').findByTestId('element-row-shared'));
    await waitFor(() => expect(selectedIn('walls')).toEqual(['shared']));
    expect(selectedIn('pipes')).toEqual([]);

    fireEvent.click(branch('pipes').getByRole('button', { name: 'Expand pipes.ifc' }));
    fireEvent.click(await branch('pipes').findByTestId('element-row-shared'), { ctrlKey: true });
    await waitFor(() => expect(selectedIn('pipes')).toEqual(['shared']));
    expect(selectedIn('walls')).toEqual(['shared']);
    expect(screen.getByTestId('element-counts')).toHaveTextContent('2 selected, 0 hidden');

    fireEvent.click(branch('walls').getByTestId('element-row-shared'));
    await waitFor(() => expect(selectedIn('pipes')).toEqual([]));
    fireEvent.click(screen.getByRole('button', { name: 'Hide' }));
    expect(hiddenIn('walls')).toEqual(['shared']);
    expect(hiddenIn('pipes')).toEqual([]);
  });

  it('searches every model and lists the matches under each', async () => {
    useElementStore.getState().setShowsAllModels(true);
    await renderPanel();
    fireEvent.change(screen.getByLabelText('Search all models'), { target: { value: 'pipe' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(await branch('pipes').findByText('1 found')).toBeInTheDocument();
    expect(await branch('walls').findByText('0 found')).toBeInTheDocument();
  });

  it('saves the models on the map under a name', async () => {
    await renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: 'Combine the 2 models on the map' }));
    fireEvent.change(screen.getByLabelText('Name of the combined model'), { target: { value: ' Clinic ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(writes).toHaveBeenCalledWith(
        expect.stringMatching(/^\/tiles\/v1\/combined-models\/[0-9a-f-]{36}$/),
        expect.objectContaining({
          method: 'PUT',
          body: JSON.stringify({ name: 'Clinic', modelIds: ['walls', 'pipes'] }),
        }),
      ),
    );
  });
});

describe('quantities of a combined model', () => {
  const GROUPING = {
    id: 'g1',
    name: 'By class',
    groups: [
      { name: 'Walls', filter: { '@classFullName': { $in: ['IfcWall'] } } },
      { name: 'Pipes', filter: { '@classFullName': { $in: ['IfcPipe'] } } },
    ],
  };
  const parts = (elements: number, cubicMetres: number, kgCo2e = 0) => ({
    elements,
    elementsWithoutVolume: 0,
    cubicMetres,
    cubicMetresWithFactor: kgCo2e === 0 ? 0 : cubicMetres,
    kgCo2e,
  });
  const MODELS = [
    {
      baseAssetId: 'walls',
      name: 'walls.ifc',
      quantities: {
        name: 'By class',
        groups: [{ name: 'Walls', ...parts(4, 10, 2500) }, { name: 'Pipes', ...parts(0, 0) }],
        notGrouped: parts(1, 2),
        hasCarbonFactors: true,
      },
      notMeasuredBecause: null,
    },
    {
      baseAssetId: 'old-pipes',
      name: 'pipes.ifc',
      quantities: {
        name: 'By class',
        groups: [{ name: 'Walls', ...parts(1, 0.5) }, { name: 'Pipes', ...parts(7, 3) }],
        notGrouped: parts(0, 0),
        hasCarbonFactors: false,
      },
      notMeasuredBecause: null,
    },
    { baseAssetId: 'beams', name: null, quantities: null, notMeasuredBecause: 'no tiled version of model beams' },
  ];
  const cellsOf = (testId: string) =>
    within(screen.getByTestId(testId))
      .getAllByRole('row')
      .slice(1)
      .map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent));

  async function openQuantities(items: unknown[]) {
    writes.mockImplementation(async (path: string, init?: RequestInit) => {
      if (init?.method === 'PUT') return { ok: true, status: 204 };
      const body = path.endsWith('/quantities') ? { models: MODELS } : { items };
      return { ok: true, status: 200, json: async () => body };
    });
    await renderPanel();
    fireEvent.click(await screen.findByRole('combobox', { name: 'Combined model' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Office' }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Quantities' }));
  }

  it('adds the groups of all models, lists each model and names the one left out', async () => {
    await openQuantities([GROUPING]);
    await screen.findByTestId('quantity-table');
    expect(cellsOf('quantity-table')).toEqual([
      ['Walls', '5', '10.50', '2,500'],
      ['Pipes', '7', '3.00', '–'],
      ['Not grouped', '1', '2.00', '–'],
      ['Total', '13', '15.50', '2,500'],
    ]);
    expect(cellsOf('quantities-by-model')).toEqual([
      ['walls.ifc', '5', '12.00', '2,500'],
      ['pipes.ifc', '8', '3.50', '–'],
    ]);
    expect(screen.getByTestId('model-not-measured')).toHaveTextContent('no tiled version of model beams');
    expect(screen.getByLabelText('CSV link')).toHaveValue(
      `${window.location.origin}/tiles/v1/combined-models/office/groupings/g1/quantities.csv`,
    );
  });

  it('saves one grouping with the values of every model on the combined model', async () => {
    const server = new FakeElementServer();
    server.answer = (request) =>
      request.url.searchParams.has('groupBy')
        ? { body: { total: 1, aggregations: [], groups: [{ value: request.path.includes('/walls/') ? 'IfcWall' : 'IfcPipe', total: 1, aggregations: [] }] } }
        : answerModel(request);
    server.install();
    await openQuantities([]);
    fireEvent.click(await screen.findByRole('button', { name: 'New grouping' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'By class' } });
    const perValue = screen.getByRole('button', { name: 'One group per value' });
    await waitFor(() => expect(perValue).toBeEnabled());
    fireEvent.click(perValue);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(writes.mock.calls.some(([, init]) => init?.method === 'PUT')).toBe(true));
    const [path, init] = writes.mock.calls.find(([, sent]) => sent?.method === 'PUT') as [string, RequestInit];
    expect(path).toMatch(/^\/tiles\/v1\/combined-models\/office\/groupings\/[0-9a-f-]{36}$/);
    expect(JSON.parse(init.body as string).groups.map(({ name }: { name: string }) => name)).toEqual(['IfcWall', 'IfcPipe']);
  });
});

describe('a combined model on a shared map', () => {
  const GROUPING = { id: 'g1', name: 'By class', groups: [{ name: 'Walls', filter: {} }] };
  const SHARED: ListedCombinedModel = { ...OFFICE, models: OFFICE.models.slice(0, 2) };
  const KEYS = 'tile_key=key-walls&tile_key=key-pipes';
  const quantities = {
    name: 'By class',
    groups: [{ name: 'Walls', elements: 2, elementsWithoutVolume: 0, cubicMetres: 1, cubicMetresWithFactor: 0, kgCo2e: 0 }],
    notGrouped: { elements: 0, elementsWithoutVolume: 0, cubicMetres: 0, cubicMetresWithFactor: 0, kgCo2e: 0 },
    hasCarbonFactors: false,
  };

  function answerSharedMap() {
    const requests: string[] = [];
    vi.stubGlobal('fetch', async (address: string) => {
      requests.push(address);
      const [path, query] = address.split('?');
      if (path === '/tiles/v1/combined-models') return Response.json({ items: query === KEYS ? [SHARED] : [] });
      if (path.endsWith('/quantities')) {
        return Response.json({ models: [{ baseAssetId: 'walls', name: 'walls.ifc', quantities, notMeasuredBecause: null }] });
      }
      if (path.endsWith('/groupings')) return Response.json({ items: [GROUPING] });
      return Response.json([]);
    });
    return requests;
  }

  async function openSharedQuantities() {
    await renderPanel();
    fireEvent.click(await screen.findByRole('combobox', { name: 'Combined model' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Office' }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Quantities' }));
    await screen.findByTestId('quantity-table');
  }

  it('is read with the keys of its models by a guest, who gets nothing to change', async () => {
    useAuthStore.setState({ token: null, loggedIn: false });
    const requests = answerSharedMap();
    await openSharedQuantities();
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      'Elements',
      'Quantities',
      'Clashes',
      'Schedule',
    ]);
    expect(requests).toEqual([
      `/tiles/v1/combined-models?${KEYS}`,
      `/tiles/v1/combined-models/office/groupings?${KEYS}`,
      `/tiles/v1/combined-models/office/groupings/g1/quantities?${KEYS}`,
    ]);
    for (const name of ['New grouping', 'Download CSV', 'Delete', 'Update Office']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });

  it('gives an editor who does not own it nothing to change', async () => {
    answerSharedMap();
    await openSharedQuantities();
    for (const name of ['New grouping', 'Download CSV', 'Delete', 'Update Office']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
    expect(screen.getByRole('button', { name: 'Combine the 2 models on the map' })).toBeInTheDocument();
  });
});

describe('the schedule of a combined model', () => {
  it('counts and selects the elements of a task in every model, by the layer of each', async () => {
    const task = {
      id: 'W', code: 'W', name: 'Walls', outline: [], plannedStart: '2027-03-01T08:00:00',
      plannedFinish: '2027-03-05T17:00:00', actualStart: null, actualFinish: null,
    };
    const linked = (ids: string[]) => ({ elementsByTask: { W: ids }, elementsWithoutTask: ['other'] });
    const answers: Record<string, unknown> = {
      '/tiles/v1/combined-models/office/schedule': {
        schedule: { fileName: 'office.xer', tasks: [task] },
        links: { taskCodeProperty: null, filters: [] },
      },
      '/tiles/v1/combined-models/office/schedule/elements': {
        models: [
          { baseAssetId: 'walls', assetId: 'walls', name: 'walls.ifc', linked: linked(['shared']), notLinkedBecause: null },
          { baseAssetId: 'old-pipes', assetId: 'pipes', name: 'pipes.ifc', linked: linked(['shared', 'pipe']), notLinkedBecause: null },
          { baseAssetId: 'beams', assetId: null, name: null, linked: null, notLinkedBecause: 'no tiled version' },
        ],
        tasksWithoutElements: [],
        missingTaskIds: [],
      },
    };
    writes.mockImplementation(async (path: string) => ({ ok: true, status: 200, json: async () => answers[path] }));
    await renderPanel();
    fireEvent.click(await screen.findByRole('combobox', { name: 'Combined model' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Office' }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Schedule' }));

    const row = await screen.findByTestId('schedule-task-W');
    expect(row).toHaveTextContent('3 elements');
    expect(screen.getByTestId('schedule-counts')).toHaveTextContent('Finished: 3');
    expect(screen.getByTestId('schedule-counts')).toHaveTextContent('always shown: 2');
    expect(screen.getByTestId('schedule-model-left-out')).toHaveTextContent('beams is left out: no tiled version.');
    fireEvent.click(row);
    expect(selectedIn('walls')).toEqual(['shared']);
    expect(selectedIn('pipes')).toEqual(['shared', 'pipe']);
  });
});

describe('clash tests between the models of a combined model', () => {
  it('lists the tests of every model and saves a new one on its first model', async () => {
    const saved = { id: 't1', name: 'Pipes alone', first: { filter: null }, second: { baseAssetId: null, filter: null },
      overlapToleranceMetres: 0.01, clearanceMetres: null, includeTouching: false, secondModelName: null, run: null };
    const server = new FakeElementServer();
    server.answer = (request) => {
      if (request.path.endsWith('/clash-tests')) return { body: { items: request.path.includes('/pipes/') ? [saved] : [] } };
      if (request.path.endsWith('/elements/properties')) return { body: { items: [], total: 0 } };
      return answerModel(request);
    };
    server.install();
    writes.mockImplementation(async () => new Response(null, { status: 204 }));
    await renderPanel();
    fireEvent.click(await screen.findByRole('combobox', { name: 'Combined model' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Office' }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Clashes' }));
    expect(await screen.findByRole('combobox', { name: 'Clash test' })).toHaveValue('Pipes alone');

    fireEvent.click(screen.getByRole('button', { name: 'New clash test' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Walls and pipes' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(writes).toHaveBeenCalled());
    const [path, init] = writes.mock.calls[0];
    expect(path).toMatch(/^\/v1\/assets\/walls\/clash-tests\/[0-9a-f-]{36}$/);
    expect(JSON.parse(init.body)).toMatchObject({ first: { filter: null }, second: { baseAssetId: 'pipes', filter: null } });
  });
});
