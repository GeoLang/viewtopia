import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { BoundingSphere, Cartesian3, type Cesium3DTileset, type Viewer } from 'cesium';
import { openCombinedModel, type CombinedModel } from '../../src/features/combinedModels/combinedModels';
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
  if (route === 'elements/source') return { body: { convertedFromRevit: false } };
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
    fireEvent.click(await screen.findByRole('textbox', { name: 'Combined model' }));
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
