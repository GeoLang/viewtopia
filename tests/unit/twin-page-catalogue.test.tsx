import { notifications, notificationsStore } from '@mantine/notifications';
import { MantineProvider } from '@mantine/core';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { serializeProject } from '../../src/features/project/projectFile';
import { useAuthStore } from '../../src/features/auth/store';
import { addEntryToMap } from '../../src/features/twinPage/addEntry';
import { parseTwinPage, type CatalogueEntry, type TwinPageContent } from '../../src/features/twinPage/content';
import { describedLayers, isAddable } from '../../src/features/twinPage/layerSources';
import { MarkdownText } from '../../src/features/twinPage/MarkdownText';
import { entryFromLayer } from '../../src/features/twinPage/newEntries';
import { ProjectCataloguePanel } from '../../src/features/twinPage/ProjectCataloguePanel';
import { PublicPagePanel } from '../../src/features/twinPage/PublicPagePanel';
import { useProjectsStore } from '../../src/projects/projectsStore';
import type { Role } from '../../src/projects/types';
import { useAgentLayerStore, type AgentLayer } from '../../src/store/agentLayers';
import { useAppStore } from '../../src/store/app';
import { changeLayers, useLayerHistoryStore } from '../../src/store/layerHistory';
import { useOgcLayerStore } from '../../src/store/ogcLayers';
import { useTiles3dLayerStore } from '../../src/store/tiles3dLayers';
import { sessionToken } from './stubs/sessions';

window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const DATASET_ID = '11111111-1111-4111-8111-111111111111';
const ASSET_ID = '22222222-2222-4222-8222-222222222222';
const IMAGE_ID = '33333333-3333-4333-8333-333333333333';
const MAIN_BRANCH = 'b-main';
const TILE_KEY = 'k3y-of-the-editor';
// point (1 2)
const POINT_WKB = [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 240, 63, 0, 0, 0, 0, 0, 0, 0, 64];

let stored: { value: TwinPageContent; updated_at: string } | null = null;
let version = 0;

function store(value: TwinPageContent) {
  version += 1;
  stored = { value, updated_at: `2026-12-31T00:00:${String(version).padStart(2, '0')}Z` };
  return stored;
}

function answer(address: string, init?: RequestInit): Response {
  const url = new URL(address, window.location.origin);
  const { pathname } = url;
  if (pathname.endsWith('/state/twin')) {
    if (init?.method !== 'PUT') return stored ? Response.json(stored) : new Response('not set', { status: 404 });
    const expected = url.searchParams.get('expected_updated_at');
    if (expected !== (stored?.updated_at ?? 'none')) return new Response('changed', { status: 409 });
    return Response.json(store(JSON.parse(String(init.body))));
  }
  if (pathname === '/api/v1/datasets') return Response.json([]);
  if (pathname === '/tiles/v1/assets') return Response.json([]);
  if (pathname === `/api/v1/datasets/${DATASET_ID}/branches`) {
    return Response.json([{ id: 'b-draft', name: 'draft' }, { id: MAIN_BRANCH, name: 'main' }]);
  }
  if (pathname === `/api/v1/datasets/${DATASET_ID}/metadata`) {
    return Response.json({ description: 'Every parcel', license: 'City [open]', license_url: 'https://city.example/licence', attribution: 'City of Toronto' });
  }
  if (pathname === `/api/v1/branches/${MAIN_BRANCH}`) return Response.json({ dataset_id: DATASET_ID });
  if (pathname.endsWith('/features/count')) return Response.json({ count: 1 });
  if (pathname.endsWith('/features')) {
    return Response.json({ features: [{ id: 'f', geometry_wkb: POINT_WKB, properties: { owner: 'Private Person', zone: 'R' } }] });
  }
  return new Response(`nothing answers ${address}`, { status: 404 });
}

const parcels = (changes: Partial<AgentLayer> = {}): AgentLayer => ({
  id: `ptolemy-branch-${MAIN_BRANCH}`,
  name: 'Parcels',
  color: '#123456',
  geojson: {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: { owner: 'Private Person' } }],
  },
  datasetIds: [DATASET_ID],
  ...changes,
});

const parcelEntry: CatalogueEntry = {
  id: '44444444-4444-4444-8444-444444444444',
  name: 'Toronto parcels',
  description: 'All **parcels**',
  credit: '',
  licence: '',
  style: { color: '#ff0000', symbology: { kind: 'categorized', field: 'zone', categories: [{ value: 'R', color: '#00ff00' }] } },
  source: { kind: 'dataset', dataset_id: DATASET_ID },
};
const pageWith = (...catalogue: CatalogueEntry[]): TwinPageContent => ({ organisation: '', title: '', introduction: '', catalogue, stories: [] });

const messages = () => notificationsStore.getState().notifications.map(({ message, title }) => `${title} ${message}`).join('\n');

function openPanel(panel: 'editor' | 'member', role: Role = 'editor') {
  useProjectsStore.setState({
    items: [{ id: 'p-1', workspaceId: 'w-1', name: 'Twin', createdAt: '', updatedAt: '', createdBy: 'ada', role }],
    activeProjectId: 'p-1',
  });
  const Panel = panel === 'editor' ? PublicPagePanel : ProjectCataloguePanel;
  return render(
    <MantineProvider>
      <Panel onClose={() => {}} />
    </MantineProvider>,
  );
}

beforeEach(() => {
  stored = null;
  version = 0;
  notifications.clean();
  vi.stubGlobal('fetch', vi.fn(async (address: string, init?: RequestInit) => answer(address, init)));
  useAuthStore.setState({ token: sessionToken('ada') });
  useAppStore.setState({ layers: [], renderer: 'maplibre', basemap: 'liberty' });
  useAgentLayerStore.setState({ layers: [], rasterLayers: [] });
  useOgcLayerStore.setState({ layers: [] });
  useTiles3dLayerStore.setState({ layers: [] });
  useLayerHistoryStore.getState().clear();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useAuthStore.setState({ token: null });
  useProjectsStore.setState({ items: [], activeProjectId: null });
});

describe('a layer of the map in the catalogue', () => {
  it('is saved by its id, without the key, the features or an address of this server', async () => {
    useAgentLayerStore.setState({ layers: [parcels({ resultUrl: `/tiles/v1/assets/x/f?tile_key=${TILE_KEY}` }), parcels({ id: 'track', name: 'Track', datasetIds: undefined, staysInBrowser: true })] });
    useTiles3dLayerStore.getState().putLayer({ id: ASSET_ID, name: 'Office', url: `/tiles/v1/assets/${ASSET_ID}/tileset.json?tile_key=${TILE_KEY}`, visible: true });
    const services = useOgcLayerStore.getState();
    services.addXyzLayer('Aerial', `${window.location.origin}/tiles/v1/assets/${IMAGE_ID}/imagery/{z}/{x}/{y}.png?tile_key=${TILE_KEY}`);
    services.addXyzLayer('Relief', '/plumb/tiles/hillshade/{z}/{x}/{y}.png');
    services.addLayer('Trees', 'https://maps.example/wms?layers=trees', 'wms');

    openPanel('editor');
    fireEvent.click(await screen.findByRole('tab', { name: 'Catalogue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add entries' }));
    expect(screen.getByText('Cannot be added. Its features stay in this browser.')).toBeInTheDocument();
    for (const name of ['Office', 'Parcels', 'Aerial', 'Relief', 'Trees']) {
      fireEvent.click(screen.getByRole('button', { name: `Add ${name}` }));
      expect(await screen.findByRole('button', { name: `Edit ${name}` })).toBeInTheDocument();
    }

    const text = JSON.stringify(stored?.value);
    for (const secret of ['tile_key', TILE_KEY, 'Private Person', 'coordinates', 'geojson', '/tiles/', '/api/', '/plumb/', window.location.origin]) {
      expect(text).not.toContain(secret);
    }
    expect(parseTwinPage(stored?.value).catalogue).toMatchObject([
      { name: 'Office', source: { kind: 'asset', asset_id: ASSET_ID, form: 'tiles3d' } },
      { name: 'Parcels', source: { kind: 'dataset', dataset_id: DATASET_ID }, style: { color: '#123456' }, credit: 'City of Toronto', description: 'Every parcel', licence: '[City \\[open\\]](<https://city.example/licence>)' },
      { name: 'Aerial', source: { kind: 'asset', asset_id: IMAGE_ID, form: 'imagery' } },
      { name: 'Relief', source: { kind: 'live_raster', layer: 'hillshade' } },
      { name: 'Trees', source: { kind: 'service', type: 'wms', url: 'https://maps.example/wms', layer: 'trees' } },
    ]);
  });

  it('is refused when it shows another branch than main', async () => {
    useAgentLayerStore.setState({ layers: [parcels({ id: 'ptolemy-branch-b-draft' })] });
    const [layer] = describedLayers();
    if (!isAddable(layer)) throw new Error('the layer cannot be added');
    await expect(entryFromLayer(layer)).rejects.toThrow('shows the branch draft');
  });
});

describe('an entry added to the map', () => {
  it('is drawn once with its style, saved in the project map, and its removal can be undone', async () => {
    await addEntryToMap(parcelEntry);
    expect(await addEntryToMap({ ...parcelEntry, id: DATASET_ID })).toBe('Toronto parcels is on the map already.');

    const { agentLayers, layerOrder } = serializeProject('');
    expect(agentLayers).toHaveLength(1);
    expect(agentLayers[0]).toMatchObject({ name: 'Toronto parcels', color: '#ff0000', symbology: { field: 'zone' }, attribution: 'City of Toronto' });
    expect(layerOrder).toEqual([agentLayers[0].id]);
    expect(useAgentLayerStore.getState().layers[0].geojson.features[0].properties?.['marker-color']).toBe('#00ff00');

    changeLayers(() => useAgentLayerStore.getState().removeLayer(agentLayers[0].id));
    expect(describedLayers()).toEqual([]);
    useLayerHistoryStore.getState().undo();
    expect(describedLayers()).toHaveLength(1);
  });

  it('of an ArcGIS layer is recognised by its address, also after the project is opened again', async () => {
    const url = 'https://gis.town.example/arcgis/rest/services/Trees/FeatureServer/0';
    vi.mocked(fetch).mockImplementation(async (address) => {
      const { searchParams, pathname } = new URL(String(address));
      if (!pathname.endsWith('/query')) return Response.json({ copyrightText: 'Town' });
      if (searchParams.has('returnCountOnly')) return Response.json({ count: 1 });
      return Response.json({ features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: {} }] });
    });
    const trees: CatalogueEntry = { ...parcelEntry, name: 'Trees', style: { color: '#00ff00' }, source: { kind: 'service', type: 'arcgis', url } };
    await addEntryToMap(trees);
    const { agentLayers } = JSON.parse(JSON.stringify(serializeProject(''))) as ReturnType<typeof serializeProject>;
    expect(agentLayers).toMatchObject([{ name: 'Trees', color: '#00ff00', attribution: 'Town' }]);
    useAgentLayerStore.getState().setLayers(agentLayers);
    expect(await addEntryToMap(trees)).toBe('Trees is on the map already.');
  });

  it('says why a private asset of another member is not added', async () => {
    const source = { kind: 'asset', asset_id: ASSET_ID, form: 'tiles3d' } as const;
    await expect(addEntryToMap({ ...parcelEntry, source })).rejects.toThrow('its owner has not opened it to you');
    expect(useTiles3dLayerStore.getState().layers).toEqual([]);
  });

  it('is found by its description in the panel of a viewer, and added from there', async () => {
    store({
      ...pageWith(),
      title: 'Our city',
      catalogue: [{ id: IMAGE_ID, name: 'Land', description: '', children: [parcelEntry] }],
    });
    openPanel('member', 'viewer');
    expect(await screen.findByText('Our city')).toBeInTheDocument();
    expect(screen.queryByText('Toronto parcels')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Search the catalogue'), { target: { value: 'PARCÉLS all' } });
    fireEvent.click(await screen.findByText('Toronto parcels'));
    expect(vi.mocked(fetch).mock.calls.every(([address]) => String(address).endsWith('/state/twin'))).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Add to map' }));
    expect(await screen.findByText('Added 1 features.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'On the map' })).toBeDisabled();
  });
});

describe('two editors', () => {
  async function openEntry() {
    store(pageWith(parcelEntry));
    openPanel('editor');
    fireEvent.click(await screen.findByRole('tab', { name: 'Catalogue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit Toronto parcels' }));
    return within(screen.getByTestId('item-form'));
  }
  const storedEntry = () => stored?.value.catalogue[0];

  it('keep both changes, with a message', async () => {
    const form = await openEntry();
    store(pageWith({ ...parcelEntry, name: 'Lots' }));
    fireEvent.change(form.getByLabelText('Credit'), { target: { value: 'City' } });
    fireEvent.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(storedEntry()).toMatchObject({ name: 'Lots', credit: 'City' }));
    expect(messages()).toContain('Another editor changed the page too');
  });

  it('do not overwrite the same text before the second one was told', async () => {
    const form = await openEntry();
    store(pageWith({ ...parcelEntry, name: 'Lots' }));
    fireEvent.change(form.getByLabelText('Name'), { target: { value: 'Plots' } });
    fireEvent.click(form.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(messages()).toContain('Your change was not saved'));
    expect(storedEntry()).toMatchObject({ name: 'Lots' });
    expect(screen.getByRole('button', { name: 'Edit Lots' })).toBeInTheDocument();
    expect(form.getByLabelText('Name')).toHaveValue('Plots');

    await act(async () => fireEvent.click(form.getByRole('button', { name: 'Save' })));
    await waitFor(() => expect(storedEntry()).toMatchObject({ name: 'Plots' }));
  });

  it('do not overwrite a page that this version cannot read', async () => {
    store({ ...pageWith(), visitors: [] } as TwinPageContent);
    openPanel('editor');
    expect(await screen.findByText(/The page could not be read/)).toHaveTextContent('visitors');
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
  });
});

describe('a description', () => {
  it('draws bold, lists and web links, and no HTML, image or other link', () => {
    const text = [
      '**bold** [site](https://a.example) [mail](mailto:a@b.example) [code](javascript:alert(1)) [path](/api/v1)',
      '',
      '- one',
      '',
      '![pixel](https://spy.example/pixel.png) <img src="https://spy.example/2.png"> <iframe src="https://spy.example"></iframe>',
      '',
      '<script>alert(1)</script>',
    ].join('\n');
    const { container } = render(
      <MantineProvider>
        <MarkdownText text={text} />
      </MantineProvider>,
    );
    expect(container.querySelector('strong')).toHaveTextContent('bold');
    expect(container.querySelector('li')).toHaveTextContent('one');
    expect([...container.querySelectorAll('a')].map((link) => link.getAttribute('href'))).toEqual(['https://a.example']);
    expect(container.querySelector('img, iframe, script')).toBeNull();
    expect(container.innerHTML).not.toContain('spy.example');
  });
});
