import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { notifications } from '@mantine/notifications';
import type { CachedResponse } from '../../src/offline/db';
import { useNetworkStore } from '../../src/offline/network';
import { visibleAttributions } from '../../src/features/attribution/attributions';
import { renderUISpec } from '../../src/viewer/uiSpec';
import { useAgentLayerStore } from '../../src/store/agentLayers';

vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

// jsdom has no indexedDB, so back the api cache with a map
const cachedResponses = new Map<string, CachedResponse>();
vi.mock('../../src/offline/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/offline/db')>()),
  apiCache: {
    get: async (url: string) => cachedResponses.get(url),
    put: async (entry: CachedResponse) => {
      cachedResponses.set(entry.url, entry);
    },
  },
}));

// No live Cesium viewer is registered in jsdom, so renderUISpec should no-op
// gracefully (it bails when getActiveCesiumViewer() is null) without throwing.
describe('renderUISpec', () => {
  it('ignores non-map specs', async () => {
    await expect(renderUISpec({ type: 'table' })).resolves.toBeUndefined();
  });

  it('handles a map spec with no active viewer without throwing', async () => {
    await expect(
      renderUISpec({
        type: 'map',
        layers: [{ name: 'London 5 km buffer', file: 'outputs/london_5km_buffer.gpkg' }],
        center: [-0.1187, 51.5019],
        zoom: 11,
      }),
    ).resolves.toBeUndefined();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.mocked(notifications.show).mockClear();
    useAgentLayerStore.setState({ layers: [], markers: [], generation: 0 });
    useNetworkStore.setState({ online: true });
    cachedResponses.clear();
  });

  it('replays a cached layer offline without touching the network', async () => {
    useNetworkStore.setState({ online: false });
    cachedResponses.set('/agent/geojson/venice_env_risk.gpkg', {
      url: '/agent/geojson/venice_env_risk.gpkg',
      method: 'GET',
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [12.33, 45.44] } },
        ],
      }),
      cachedAt: Date.now(),
      ttl: 0,
    });
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('network down'))));

    await renderUISpec({
      type: 'map',
      layers: [{ name: 'Flood risk', file: 'outputs/venice_env_risk.gpkg' }],
    });

    expect(fetch).not.toHaveBeenCalled();
    const [layer] = useAgentLayerStore.getState().layers;
    expect(layer.name).toBe('Flood risk');
    expect(layer.geojson.features).toHaveLength(1);
    expect(notifications.show).not.toHaveBeenCalled();
  });

  it('credits every ptolemy dataset an exported file was read from', async () => {
    const feature = (credit: unknown) => ({
      type: 'Feature',
      properties: { ptolemy_attribution: credit },
      geometry: { type: 'Point', coordinates: [-79.38, 43.65] },
    });
    const file = {
      type: 'FeatureCollection',
      features: ['City of Toronto', 'City of Toronto', null, 'Statistics Canada'].map(feature),
    };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(file))));

    await renderUISpec({ type: 'map', layers: [{ name: 'Parcels', file: 'outputs/parcels.gpkg' }] });

    expect(visibleAttributions(useAgentLayerStore.getState().layers)).toEqual([
      'City of Toronto',
      'Statistics Canada',
    ]);
  });

  it('says sign-in is needed when replay gets 401s', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('unauthorized', { status: 401 }))),
    );

    await renderUISpec({
      type: 'map',
      layers: [{ name: 'Flood risk', file: 'outputs/venice_env_risk.gpkg' }],
    });

    expect(useAgentLayerStore.getState().layers).toHaveLength(0);
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Sign in required' }),
    );
  });

  it('names the workspace when replay gets 404s', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('File not found', { status: 404 }))),
    );

    await renderUISpec({
      type: 'map',
      layers: [{ name: 'Flood risk', file: 'outputs/venice_env_risk.gpkg' }],
    });

    expect(useAgentLayerStore.getState().layers).toHaveLength(0);
    const [notice] = vi.mocked(notifications.show).mock.calls[0];
    expect(notice.title).toBe('Layers are not in this workspace');
    expect(notice.message).toContain('belong to the account that ran them');
  });

  it('leaves the globe alone when the agent emits a map with no layers', async () => {
    const existing = {
      id: 'kept',
      name: 'Flood risk',
      color: '#3388ff',
      geojson: { type: 'FeatureCollection' as const, features: [] },
    };
    useAgentLayerStore.setState({ layers: [existing], generation: 4 });
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('not expected'))));

    await renderUISpec({ type: 'map', layers: [], center: [2.35, 48.85], zoom: 12 });

    expect(fetch).not.toHaveBeenCalled();
    expect(useAgentLayerStore.getState().layers).toEqual([existing]);
    expect(useAgentLayerStore.getState().generation).toBe(4);
  });

  it('hides the layers already on the map instead of dropping them', async () => {
    const imported = {
      id: 'census',
      name: 'toronto_census_da',
      color: '#38bdf8',
      geojson: {
        type: 'FeatureCollection' as const,
        features: [
          { type: 'Feature' as const, properties: {}, geometry: { type: 'Point' as const, coordinates: [-79.4, 43.7] } },
        ],
      },
    };
    useAgentLayerStore.setState({ layers: [imported], generation: 1, frame: null });
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              type: 'FeatureCollection',
              features: [
                { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [-79.38, 43.65] } },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        ),
      ),
    );

    await renderUISpec({
      type: 'map',
      layers: [{ name: 'Trade areas', file: 'outputs/candidate_trade_areas.gpkg' }],
    });

    const state = useAgentLayerStore.getState();
    expect(state.layers.map((l) => [l.id, l.visible])).toEqual([
      ['census', false],
      ['spec-candidate_trade_areas.gpkg', undefined],
    ]);
    expect(state.generation).toBe(2);
    expect(state.frame).not.toBeNull();

    // the same file drawn again replaces its own layer, not the imported one
    await renderUISpec({
      type: 'map',
      layers: [{ name: 'Trade areas', file: 'outputs/candidate_trade_areas.gpkg' }],
    });
    expect(state.layers.length).toBe(2);
    expect(useAgentLayerStore.getState().layers.map((l) => l.id)).toEqual([
      'census',
      'spec-candidate_trade_areas.gpkg',
    ]);
  });

  it('keeps the source path on the layer it puts in the store', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              type: 'FeatureCollection',
              features: [
                { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [12.33, 45.44] } },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        ),
      ),
    );

    await renderUISpec({
      type: 'map',
      layers: [{ name: 'Flood risk', file: 'outputs/venice_env_risk.gpkg' }],
    });

    const [layer] = useAgentLayerStore.getState().layers;
    // the endpoint takes the basename, the layer keeps the relative path so the
    // layer panel can offer a download
    expect(fetch).toHaveBeenCalledWith('/agent/geojson/venice_env_risk.gpkg', {
      headers: expect.anything(),
    });
    expect(layer.path).toBe('outputs/venice_env_risk.gpkg');
    expect(layer.name).toBe('Flood risk');
  });
});

describe('a ui_spec layer of scored sites', () => {
  beforeEach(() => useAgentLayerStore.getState().clear());
  afterEach(() => useAgentLayerStore.getState().clear());

  it('goes on the map numbered, with a repeated place listed once', async () => {
    const site = (name: string, rank: number, lon: number): GeoJSON.Feature => ({
      type: 'Feature',
      properties: { name, rank, total_score: 60 - rank, population_score: 60 - rank, population_weight: 1 },
      geometry: { type: 'Point', coordinates: [lon, 43.65] },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              type: 'FeatureCollection',
              features: [site('Mall', 1, -79.4), site('Mall unit 2', 2, -79.4), site('Plaza', 3, -79.5)],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        ),
      ),
    );

    await renderUISpec({ type: 'map', layers: [{ name: 'Site scores', file: 'outputs/site_scores.gpkg' }] });

    const [layer] = useAgentLayerStore.getState().layers;
    expect(layer.geojson.features.map((f) => [f.properties?.rank, f.properties?.name])).toEqual([
      [1, 'Mall'],
      [2, 'Plaza'],
    ]);
    expect(layer.style).toMatchObject({ markerNumberField: 'rank', markerTitleField: 'name' });
  });
});

describe('a ui_spec layer that names a column to shade by', () => {
  const cell = (gap_score: number, lon: number): GeoJSON.Feature => ({
    type: 'Feature',
    properties: { gap_score, cell_id: `c${lon}` },
    geometry: {
      type: 'Polygon',
      coordinates: [[[lon, 45], [lon + 1, 45], [lon + 1, 46], [lon, 46], [lon, 45]]],
    },
  });

  const serveCells = () =>
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(
            JSON.stringify({
              type: 'FeatureCollection',
              features: [cell(0, 10), cell(1, 11), cell(2, 12)],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          ),
        ),
      ),
    );

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.mocked(notifications.show).mockClear();
    useAgentLayerStore.setState({ layers: [], markers: [], generation: 0 });
  });

  it('shades the layer by that column without the user picking it', async () => {
    serveCells();

    await renderUISpec({
      type: 'map',
      layers: [{ name: 'Service gaps', file: 'outputs/gaps.gpkg', shade_by: 'gap_score' }],
    });

    const [layer] = useAgentLayerStore.getState().layers;
    expect(layer.symbology).toMatchObject({ kind: 'graduated', field: 'gap_score' });
    const fills = layer.geojson.features.map((f) => f.properties?.fill);
    expect(new Set(fills).size).toBe(3);
    expect(notifications.show).not.toHaveBeenCalled();
  });

  it('leaves the layer unshaded when the file has no such column', async () => {
    serveCells();

    await renderUISpec({
      type: 'map',
      layers: [{ name: 'Service gaps', file: 'outputs/gaps.gpkg', shade_by: 'overall_risk' }],
    });

    const [layer] = useAgentLayerStore.getState().layers;
    expect(layer.symbology).toBeUndefined();
    expect(layer.geojson.features).toHaveLength(3);
    expect(layer.geojson.features[0].properties?.fill).toBeUndefined();
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Layer drawn in one colour',
        message: 'Service gaps has no column overall_risk. It carries: gap_score, cell_id',
      }),
    );
  });


  it('lets the user drop the suggestion again', async () => {
    serveCells();

    await renderUISpec({
      type: 'map',
      layers: [{ name: 'Service gaps', file: 'outputs/gaps.gpkg', shade_by: 'gap_score' }],
    });

    const [shaded] = useAgentLayerStore.getState().layers;
    useAgentLayerStore.getState().setSymbology(shaded.id, null);

    const [plain] = useAgentLayerStore.getState().layers;
    expect(plain.symbology).toBeUndefined();
    expect(plain.geojson.features.map((f) => f.properties?.fill)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });
});

describe('agentLayersBounds', () => {
  it('pads a single-point layer to a visible extent instead of max zoom', async () => {
    const { agentLayersBounds } = await import('../../src/hooks/agentLayerBounds');
    const bounds = agentLayersBounds([
      {
        id: 'p',
        name: 'point',
        color: '#3388ff',
        geojson: {
          type: 'FeatureCollection',
          features: [
            { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [2.32, 48.86] } },
          ],
        },
      },
    ]);
    expect(bounds).not.toBeNull();
    const [w, s, e, n] = bounds!;
    expect(e - w).toBeCloseTo(0.01, 5);
    expect(n - s).toBeCloseTo(0.01, 5);
    expect((w + e) / 2).toBeCloseTo(2.32);
    expect((s + n) / 2).toBeCloseTo(48.86);
  });
});
