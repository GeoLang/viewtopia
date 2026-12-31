import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALL_TOOL_MENU_ITEMS, PLUGIN_SERVICES } from '../../src/components/toolMenus';

window.matchMedia = vi.fn().mockReturnValue({ matches: false });

// vite fixes the mode at build time, so each test loads the modules after setting it
beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('fetch', vi.fn(async (address: string) => {
    throw new Error(`unexpected request to ${address}`);
  }));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const serviceTools = ALL_TOOL_MENU_ITEMS.filter(({ service }) => service);

describe('the viewer without a server', () => {
  beforeEach(() => vi.stubEnv('MODE', 'static'));

  it('keeps every tool that needs no service, and only those', async () => {
    const { AVAILABLE_TOOLS } = await import('../../src/components/availableTools');
    expect(AVAILABLE_TOOLS).toEqual(ALL_TOOL_MENU_ITEMS.filter(({ service }) => !service));
    expect(AVAILABLE_TOOLS.length).toBeLessThan(ALL_TOOL_MENU_ITEMS.length);
  });

  it('refuses the panels of a service in the chat action', async () => {
    await import('../../src/actions/panel');
    const { runAction } = await import('../../src/actions/registry');
    await expect(runAction('panel.open', { panel: 'rasterTools' })).rejects.toThrow('panel must be one of');
    await expect(runAction('panel.open', { panel: 'dataSources' })).resolves.toEqual({ text: 'Opened the Data Sources panel.' });
  });

  it('has no plugin that needs a service or draws tiles of unchecked providers', async () => {
    const { getPlugins } = await import('../../src/plugins/registry');
    const ids = getPlugins().map(({ id }) => id);
    expect(ids).toContain('coordinate-tools');
    expect(ids).not.toContain('basemap-catalog');
    expect(ids.filter((id) => id in PLUGIN_SERVICES)).toEqual([]);
  });

  it('draws no basemap of carto or esri, with a carto key in the environment too', async () => {
    vi.stubEnv('VITE_CARTO_API_KEY', 'abc123');
    const { BASEMAP_OPTIONS, rasterTiles } = await import('../../src/hooks/basemapTiles');
    expect(BASEMAP_OPTIONS.map(({ value }) => value)).not.toContain('satellite');
    for (const basemap of ['dark', 'liberty', 'satellite']) {
      expect(rasterTiles(basemap)?.url).toBe('https://tile.openstreetmap.org/{z}/{x}/{y}.png');
    }
  });

  it('routes between typed coordinates and asks the public router only', async () => {
    const answer = { routes: [{ distance: 1, duration: 1, geometry: { coordinates: [[2, 48], [3, 49]] } }] };
    const request = vi.fn(async (_address: string) => Response.json(answer));
    vi.stubGlobal('fetch', request);
    const { geocode } = await import('../../src/services/geocode');
    const { route } = await import('../../src/services/route');
    const [[from], [to]] = await Promise.all([geocode('48, 2'), geocode('49 3')]);
    expect((await route(from, to))?.source).toBe('osrm');
    expect(request.mock.calls.map(([address]) => new URL(address).host)).toEqual(['router.project-osrm.org']);
    await expect(geocode('Paris')).rejects.toThrow('no place search');
  });

  it('sends no imported file to the chat', async () => {
    const { uploadFileToAgent } = await import('../../src/features/dataSources/uploadToAgent');
    await uploadFileToAgent(new File(['{}'], 'roads.geojson'));
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('the viewer with a server', () => {
  it('lists the tools of a service', async () => {
    const { AVAILABLE_TOOLS } = await import('../../src/components/availableTools');
    expect(AVAILABLE_TOOLS).toEqual(ALL_TOOL_MENU_ITEMS);
    expect(serviceTools.length).toBeGreaterThan(0);
  });

  it('reads typed coordinates without the place search', async () => {
    const { geocode } = await import('../../src/services/geocode');
    expect(await geocode(' 48.85, 2.35 ')).toMatchObject([{ lat: 48.85, lng: 2.35, matchType: 'exact' }]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('says that a missing service is not on this server', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('not found', { status: 404 })));
    const { geocode } = await import('../../src/services/geocode');
    const { fetchDatasets } = await import('../../src/lib/branchFeatures');
    const { fetchRunHistory } = await import('../../src/features/runs/runHistory');
    await expect(geocode('Paris')).rejects.toThrow('place search is not on this server');
    await expect(fetchDatasets()).rejects.toThrow('ptolemy (data) is not on this server');
    await expect(fetchRunHistory()).rejects.toThrow('The pipeline runner is not on this server.');
  });

  it('stays online when the file of the connection check is missing, and not when the server is down', async () => {
    let status = 404;
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status })));
    const { initNetworkMonitor, isOnline, useNetworkStore } = await import('../../src/offline/network');
    initNetworkMonitor();
    await vi.waitFor(() => expect(useNetworkStore.getState().lastCheckedAt).not.toBeNull());
    expect(isOnline()).toBe(true);
    status = 502;
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(isOnline()).toBe(false));
  });
});
