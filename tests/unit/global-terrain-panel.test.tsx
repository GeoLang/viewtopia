import { describe, it, expect, beforeEach, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';

// only the provider plumbing is under test, so the WebGL bundle stays out
const terrain = vi.hoisted(() => {
  const listeners: (() => void)[] = [];
  const errorEvent = { addEventListener: (listener: () => void) => listeners.push(listener) };
  return {
    from: (url: string) => ({ url, errorEvent }),
    failTile: () => {
      for (const listener of listeners) listener();
    },
  };
});

vi.mock('cesium', () => ({
  createWorldTerrainAsync: vi.fn(async () => terrain.from('world')),
  CesiumTerrainProvider: { fromUrl: vi.fn(async (url: string) => terrain.from(url)) },
  EllipsoidTerrainProvider: class {},
}));

vi.mock('../../src/features/terrain/publicTerrainProvider', () => ({
  publicTerrainProvider: () => terrain.from('public tiles'),
}));

vi.mock('../../src/viewer/registry', () => ({
  getActiveCesiumViewer: vi.fn(() => null),
  getActiveMapLibre: vi.fn(() => null),
  getActiveDeckOverlay: vi.fn(() => null),
}));

import { CesiumTerrainProvider } from 'cesium';
import { GlobalTerrainPanel } from '../../src/components/tools/GlobalTerrainPanel';
import { getActiveCesiumViewer, getActiveMapLibre } from '../../src/viewer/registry';
import { useAppStore } from '../../src/store/app';
import { useAuthStore } from '../../src/features/auth/store';

// MantineProvider reads the color scheme through matchMedia, missing from jsdom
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

function fakeViewer() {
  return {
    scene: { verticalExaggeration: 1 },
    terrainProvider: null as unknown,
    isDestroyed: () => false,
  };
}

const useViewer = (v: ReturnType<typeof fakeViewer> | null) =>
  vi.mocked(getActiveCesiumViewer).mockReturnValue(v as never);

const bundleListResponse = (names: unknown) =>
  vi.fn(async () => ({ ok: true, status: 200, json: async () => names }));

const serveTerrain = (names: string[], layerJson: Response) =>
  vi.fn(async (url: string) =>
    url.endsWith('/layer.json') ? layerJson : new Response(JSON.stringify(names)),
  );

const renderPanel = () =>
  render(
    <MantineProvider env="test">
      <GlobalTerrainPanel onClose={() => {}} />
    </MantineProvider>,
  );

const openProviderSelect = () =>
  fireEvent.click(screen.getByRole('combobox', { name: 'Provider' }));

async function selectProvider(name: string) {
  openProviderSelect();
  fireEvent.click(await screen.findByRole('option', { name }));
}

const enableTerrain = () =>
  fireEvent.click(screen.getByRole('button', { name: /enable terrain/i }));

beforeEach(() => {
  // vitest globals are off, so testing-library's auto cleanup doesn't run
  cleanup();
  vi.clearAllMocks();
  useViewer(fakeViewer());
  useAppStore.setState({ renderer: 'cesium' });
  useAuthStore.setState({ token: null, loggedIn: false });
});

describe('GlobalTerrainPanel terrain bundles', () => {
  it('lists a bundle per name returned by the terrain service', async () => {
    const fetchMock = bundleListResponse(['alps', 'pyrenees']);
    vi.stubGlobal('fetch', fetchMock);
    renderPanel();

    openProviderSelect();

    expect(await screen.findByRole('option', { name: 'alps' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'pyrenees' })).toBeInTheDocument();
    expect(screen.getByText('Terrain bundles')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/tiles/v1/terrain/bundles', { headers: {} });
  });

  it('asks for the bundle list with the bearer, which is what adds the user\'s own DEM uploads', async () => {
    useAuthStore.setState({ token: 'jwt-token', loggedIn: true });
    const fetchMock = bundleListResponse(['alps']);
    vi.stubGlobal('fetch', fetchMock);
    renderPanel();

    openProviderSelect();

    expect(await screen.findByRole('option', { name: 'alps' })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/tiles/v1/terrain/bundles', {
      headers: { Authorization: 'Bearer jwt-token' },
    });
  });

  it('ends the session when the bundle list refuses its token', async () => {
    useAuthStore.setState({
      token: `header.${btoa(JSON.stringify({ exp: 4102444800 }))}.signature`,
      loggedIn: true,
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 401, json: async () => ({}) })),
    );
    renderPanel();

    await waitFor(() => expect(useAuthStore.getState().token).toBeNull());
  });

  it('loads a chosen bundle from its own directory, trailing slash included', async () => {
    const viewer = fakeViewer();
    useViewer(viewer);
    vi.stubGlobal('fetch', bundleListResponse(['alps']));
    renderPanel();

    await selectProvider('alps');
    enableTerrain();

    expect(await screen.findByTestId('terrain-status')).toHaveTextContent(
      'Terrain bundle alps enabled',
    );
    expect(CesiumTerrainProvider.fromUrl).toHaveBeenCalledWith('/tiles/v1/terrain/bundles/alps/');
    expect(viewer.terrainProvider).toMatchObject({ url: '/tiles/v1/terrain/bundles/alps/' });
    expect(screen.getByText('/tiles/v1/terrain/bundles/alps/')).toBeInTheDocument();
  });

  it('reports a bundle that will not load and leaves the terrain alone', async () => {
    const viewer = fakeViewer();
    useViewer(viewer);
    vi.stubGlobal('fetch', serveTerrain(['alps'], new Response(null, { status: 404 })));
    renderPanel();

    await selectProvider('alps');
    enableTerrain();

    await waitFor(() =>
      expect(screen.getByTestId('terrain-status')).toHaveTextContent(
        'Terrain failed: /tiles/v1/terrain/bundles/alps/layer.json answered HTTP 404',
      ),
    );
    expect(CesiumTerrainProvider.fromUrl).not.toHaveBeenCalled();
    expect(viewer.terrainProvider).toBeNull();
  });

  it('offers no bundle group when the service has no bundles', async () => {
    vi.stubGlobal('fetch', bundleListResponse([]));
    renderPanel();

    openProviderSelect();

    expect(await screen.findByRole('option', { name: 'Platform terrain' })).toBeInTheDocument();
    expect(screen.queryByText('Terrain bundles')).toBeNull();
    expect(screen.getAllByRole('option')).toHaveLength(4);
  });

  it('offers no bundle group when no terrain service answers', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) })),
    );
    renderPanel();

    openProviderSelect();

    expect(await screen.findByRole('option', { name: 'Platform terrain' })).toBeInTheDocument();
    expect(screen.queryByText('Terrain bundles')).toBeNull();
    expect(screen.getAllByRole('option')).toHaveLength(4);
  });

  it('keeps the platform terrain provider working when the bundle fetch rejects', async () => {
    const viewer = fakeViewer();
    useViewer(viewer);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.endsWith('/layer.json')) return new Response('{}');
        throw new TypeError('Failed to fetch');
      }),
    );
    renderPanel();

    enableTerrain();

    expect(await screen.findByTestId('terrain-status')).toHaveTextContent(
      'Platform terrain enabled',
    );
    expect(CesiumTerrainProvider.fromUrl).toHaveBeenCalledWith('/tiles/v1/terrain/');
    expect(screen.queryByText('Terrain bundles')).toBeNull();
  });
});

describe('GlobalTerrainPanel platform terrain', () => {
  it('gives way to the public tiles when the service does not answer, and shows why', async () => {
    const viewer = fakeViewer();
    useViewer(viewer);
    vi.stubGlobal('fetch', serveTerrain([], new Response(null, { status: 404 })));
    renderPanel();

    enableTerrain();

    expect(await screen.findByText('Public terrain tiles enabled')).toBeInTheDocument();
    expect(screen.getByTestId('platform-terrain-problem')).toHaveTextContent(
      '/tiles/v1/terrain/layer.json answered HTTP 404',
    );
    expect(screen.getByTestId('terrain-credit')).toHaveTextContent('U.S. Geological Survey');
    expect(viewer.terrainProvider).toMatchObject({ url: 'public tiles' });
  });

  it('gives way when the service answers with the html of a single page app', async () => {
    const viewer = fakeViewer();
    useViewer(viewer);
    vi.stubGlobal('fetch', serveTerrain([], new Response('<!doctype html>')));
    renderPanel();

    enableTerrain();

    expect(await screen.findByText('Public terrain tiles enabled')).toBeInTheDocument();
    expect(viewer.terrainProvider).toMatchObject({ url: 'public tiles' });
  });

  it('shows that tiles fail after the terrain was enabled', async () => {
    vi.stubGlobal('fetch', serveTerrain([], new Response('{}')));
    renderPanel();
    enableTerrain();
    expect(await screen.findByText('Platform terrain enabled')).toBeInTheDocument();

    act(() => terrain.failTile());

    expect(screen.getByTestId('terrain-status')).toHaveTextContent('Terrain tiles did not load');
  });
});

function fakeMap() {
  const listeners = new Map<string, (event: object) => void>();
  const sources: Record<string, object> = {};
  return {
    sources,
    fire: (type: string, event: object) => act(() => listeners.get(type)?.(event)),
    isStyleLoaded: () => true,
    getTerrain: () => null,
    setTerrain: vi.fn(),
    getSource: (id: string) => sources[id],
    addSource: (id: string, source: object) => {
      sources[id] = source;
    },
    removeSource: (id: string) => {
      delete sources[id];
    },
    on: (type: string, listener: (event: object) => void) => listeners.set(type, listener),
    off: (type: string) => listeners.delete(type),
  };
}

describe('GlobalTerrainPanel on MapLibre', () => {
  let map: ReturnType<typeof fakeMap>;

  beforeEach(() => {
    map = fakeMap();
    vi.mocked(getActiveMapLibre).mockReturnValue(map as never);
    useAppStore.setState({ renderer: 'maplibre' });
  });

  it('draws the terrain of the server when it answers', async () => {
    vi.stubGlobal('fetch', serveTerrain([], new Response('{}')));
    renderPanel();
    enableTerrain();

    expect(await screen.findByText('Platform terrain enabled')).toBeInTheDocument();
    expect(map.sources['stack-terrain-dem']).toMatchObject({
      tiles: ['/tiles/v1/terrain/rgb/{z}/{x}/{y}.png'],
      encoding: 'mapbox',
    });
  });

  it('draws the public tiles with their credit when no server answers', async () => {
    vi.stubGlobal('fetch', serveTerrain([], new Response(null, { status: 502 })));
    renderPanel();
    enableTerrain();

    expect(await screen.findByText('Public terrain tiles enabled')).toBeInTheDocument();
    expect(map.sources['stack-terrain-dem']).toMatchObject({
      tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
      encoding: 'terrarium',
      attribution: expect.stringContaining('Mapzen'),
    });
  });

  it('shows a missing tile, which maplibre does not report as an error', async () => {
    vi.stubGlobal('fetch', serveTerrain([], new Response('{}')));
    renderPanel();
    enableTerrain();
    expect(await screen.findByText('Platform terrain enabled')).toBeInTheDocument();

    map.fire('sourcedata', { sourceId: 'stack-terrain-dem', tile: { state: 'loaded' } });
    expect(screen.getByTestId('terrain-status')).toHaveTextContent('Platform terrain enabled');
    map.fire('sourcedata', { sourceId: 'stack-terrain-dem', tile: { state: 'errored' } });

    expect(screen.getByTestId('terrain-status')).toHaveTextContent('Terrain tiles did not load');
  });
});

describe('GlobalTerrainPanel global terrain', () => {
  it('loads the global terrain route and says which levels have relief', async () => {
    const viewer = fakeViewer();
    useViewer(viewer);
    vi.stubGlobal('fetch', bundleListResponse([]));
    renderPanel();

    await selectProvider('Global terrain');
    enableTerrain();

    expect(await screen.findByTestId('terrain-status')).toHaveTextContent('Global terrain enabled');
    expect(CesiumTerrainProvider.fromUrl).toHaveBeenCalledWith('/tiles/v1/terrain/global/');
    expect(viewer.terrainProvider).toMatchObject({ url: '/tiles/v1/terrain/global/' });
    expect(screen.getByText('/tiles/v1/terrain/global/')).toBeInTheDocument();
    expect(screen.getByText(/Levels 0 to 6 are the geoid surface/)).toBeInTheDocument();
  });

  it('shows the variables the 503 of an unconfigured stack names, and leaves the terrain alone', async () => {
    const missing =
      'global terrain is not configured, set TILETOPIA_GLOBAL_TERRAIN_DEM_URL, TILETOPIA_GLOBAL_TERRAIN_GEOID_URL, TILETOPIA_GLOBAL_TERRAIN_CACHE_DIR';
    const viewer = fakeViewer();
    useViewer(viewer);
    vi.stubGlobal('fetch', serveTerrain([], new Response(missing, { status: 503 })));
    renderPanel();

    await selectProvider('Global terrain');
    enableTerrain();

    await waitFor(() =>
      expect(screen.getByTestId('terrain-status')).toHaveTextContent(`Terrain failed: ${missing}`),
    );
    expect(CesiumTerrainProvider.fromUrl).not.toHaveBeenCalled();
    expect(viewer.terrainProvider).toBeNull();
  });
});
