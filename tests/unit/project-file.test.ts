import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  serializeProject,
  parseProject,
  applyProject,
  asProject,
} from '../../src/features/project/projectFile';
import { useAppStore } from '../../src/store/app';
import { useAgentLayerStore, type AgentLayer } from '../../src/store/agentLayers';
import { layerOrder, stackLayers, useLayerOrderStore } from '../../src/store/layerOrder';
import { useOgcLayerStore, wfsAgentLayerId } from '../../src/store/ogcLayers';
import { useSplitViewStore } from '../../src/store/splitView';
import { useTiles3dLayerStore } from '../../src/store/tiles3dLayers';
import { setSharedCamera } from '../../src/hooks/sharedCamera';
import { cornersOfBbox } from '../../src/overlay/georeference';

const ARCHIVE_URL = 'https://archives.example/parcels.pmtiles';
const ARCHIVE_INFO = { kind: 'vector' as const, vectorLayers: ['parcels'], minZoom: 0, maxZoom: 12 };

// reading a pmtiles header is a range request over the network
vi.mock('../../src/features/pmtiles/source', () => ({
  addRemotePmtiles: vi.fn(async () => ARCHIVE_INFO),
  addLocalPmtiles: vi.fn(),
  registerPmtilesProtocol: vi.fn(),
}));

const { addRemotePmtiles } = await import('../../src/features/pmtiles/source');

const venice: AgentLayer = {
  id: 'venice',
  name: 'Venice canals',
  color: '#38bdf8',
  geojson: {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { depth: 3 },
        geometry: { type: 'Point', coordinates: [12.33, 45.44] },
      },
    ],
  },
  style: { opacity: 0.6 },
  path: 'outputs/venice.gpkg',
};

function resetStores() {
  useAppStore.setState({ renderer: 'cesium', basemap: 'liberty', customBasemap: null });
  useAgentLayerStore.setState({
    layers: [],
    rasterLayers: [],
    editingRasterId: null,
    markers: [],
    generation: 0,
  });
  useOgcLayerStore.setState({ layers: [] });
  useLayerOrderStore.setState({ ids: [] });
  useTiles3dLayerStore.setState({ layers: [], loaded: {} });
  useSplitViewStore.setState({
    active: false,
    comparePanes: [{ renderer: 'maplibre', basemap: 'dark' }],
  });
}

// applyProject polls for a Cesium viewer that never arrives in jsdom, so run the
// poll out on fake timers rather than leaving it live between tests
function flushCameraPoll() {
  vi.advanceTimersByTime(4200);
}

beforeEach(() => {
  vi.useFakeTimers();
  resetStores();
  setSharedCamera({ longitude: 0, latitude: 20, zoom: 2, bearing: 0, pitch: 0 });
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  resetStores();
});

/** A parsed project holding nothing but the given services. */
function projectWithOgcLayers(layers: unknown[]) {
  return parseProject(JSON.stringify({ ...serializeProject('p'), ogcLayers: layers }));
}

const savedArchive = {
  id: 'parcels',
  name: 'Parcels',
  type: 'pmtiles',
  url: ARCHIVE_URL,
  opacity: 0.4,
  // written by the session that saved the project, unusable in this one
  pmtiles: { kind: 'vector', vectorLayers: ['stale'], minZoom: 0, maxZoom: 4 },
};

describe('a layer styled by its data', () => {
  const depths = { kind: 'categorized' as const, field: 'depth', categories: [{ value: 3, color: '#ff0000' }] };

  it('is saved once, and is styled again when the project opens', () => {
    useAgentLayerStore.getState().setLayers([venice]);
    useAgentLayerStore.getState().setSymbology('venice', depths);

    const saved = JSON.stringify(serializeProject('venice study'));
    const [savedLayer] = JSON.parse(saved).agentLayers;
    expect(savedLayer.geojson).toEqual(venice.geojson);
    expect(savedLayer).not.toHaveProperty('sourceGeojson');

    resetStores();
    applyProject(parseProject(saved));
    flushCameraPoll();

    const [opened] = useAgentLayerStore.getState().layers;
    expect(opened.geojson.features[0].properties).toEqual({ depth: 3, 'marker-color': '#ff0000' });

    useAgentLayerStore.getState().setSymbology('venice', null);
    expect(useAgentLayerStore.getState().layers[0].geojson).toEqual(venice.geojson);
  });
});

describe('project round trip', () => {
  it('restores renderer, basemap, layers, markers, ogc services and split view', () => {
    useAppStore.setState({ renderer: 'maplibre', basemap: 'dark' });
    useAgentLayerStore.getState().setLayers([venice]);
    useAgentLayerStore.setState({
      markers: [{ id: 'm1', lon: 12.33, lat: 45.44, color: '#f00', label: 'dock' }],
    });
    useOgcLayerStore.getState().addLayer('bathymetry', 'https://example.org/wms', 'wms');
    useSplitViewStore.setState({
      active: true,
      comparePanes: [{ renderer: 'cesium', basemap: 'satellite' }],
    });

    const saved = JSON.stringify(serializeProject('venice study'));
    resetStores();

    applyProject(parseProject(saved));
    flushCameraPoll();

    const app = useAppStore.getState();
    expect(app.renderer).toBe('maplibre');
    expect(app.basemap).toBe('dark');

    const agent = useAgentLayerStore.getState();
    expect(agent.layers).toHaveLength(1);
    expect(agent.layers[0].name).toBe('Venice canals');
    expect(agent.layers[0].path).toBe('outputs/venice.gpkg');
    expect(agent.layers[0].style?.opacity).toBe(0.6);
    expect(agent.layers[0].geojson.features[0].geometry).toEqual({
      type: 'Point',
      coordinates: [12.33, 45.44],
    });
    expect(agent.markers).toEqual([
      { id: 'm1', lon: 12.33, lat: 45.44, color: '#f00', label: 'dock' },
    ]);

    const ogc = useOgcLayerStore.getState().layers;
    expect(ogc).toHaveLength(1);
    expect(ogc[0]).toMatchObject({
      name: 'bathymetry',
      url: 'https://example.org/wms',
      type: 'wms',
    });

    const split = useSplitViewStore.getState();
    expect(split.active).toBe(true);
    expect(split.comparePanes).toEqual([{ renderer: 'cesium', basemap: 'satellite' }]);
  });

  it('keeps the drawing order, with a picture that arrives after the other layers', () => {
    const plan = {
      id: 'plan',
      name: 'Plan',
      url: 'data:image/png;base64,AAA',
      corners: cornersOfBbox([12, 45, 13, 46]),
      visible: true,
      opacity: 1,
    };
    useAgentLayerStore.setState({ layers: [venice], rasterLayers: [plan] });
    useOgcLayerStore.setState({ layers: [{ id: 'photo', name: 'Photo', type: 'wms', url: 'https://maps.example/wms' }] });
    stackLayers(['venice', 'plan', 'photo']);
    const saved = JSON.stringify(serializeProject('order'));

    stackLayers(['photo', 'plan', 'venice']);
    applyProject(parseProject(saved));
    flushCameraPoll();
    expect(serializeProject('order').layerOrder).toEqual(['venice', 'plan', 'photo']);

    useAgentLayerStore.setState({ missingOverlays: [], rasterLayers: [plan] });
    expect(layerOrder()).toEqual(['venice', 'plan', 'photo']);
  });

  it('keeps a 2D compare pane and drops one naming no renderer', () => {
    useSplitViewStore.setState({
      active: true,
      comparePanes: [
        { renderer: 'leaflet', basemap: 'osm' },
        { renderer: 'maplibre', basemap: 'dark' },
      ],
    });

    const saved = JSON.parse(JSON.stringify(serializeProject('four up')));
    saved.splitView.comparePanes.push({ renderer: 'globe', basemap: 'osm' });
    resetStores();

    applyProject(parseProject(JSON.stringify(saved)));
    flushCameraPoll();

    expect(useSplitViewStore.getState().comparePanes).toEqual([
      { renderer: 'leaflet', basemap: 'osm' },
      { renderer: 'maplibre', basemap: 'dark' },
    ]);
  });

  it('names an image overlay and its placement, without the bitmap', () => {
    useAgentLayerStore.getState().addRasterLayer({
      id: 'plan',
      name: 'site plan.png',
      url: 'data:image/png;base64,AAA',
      corners: cornersOfBbox([12, 45, 13, 46]),
      opacity: 0.5,
      visible: false,
    });

    const saved = parseProject(JSON.stringify(serializeProject('site')));

    expect(saved.imageOverlays).toEqual([
      {
        id: 'plan',
        name: 'site plan.png',
        corners: cornersOfBbox([12, 45, 13, 46]),
        opacity: 0.5,
        visible: false,
      },
    ]);
    // megabytes of data URL have no business in a shared JSON file
    expect(JSON.stringify(saved)).not.toContain('base64');
  });

  it('forgets the attachment an image overlay had in the project it was saved from', () => {
    const overlay = { id: 'plan', name: 'site plan.png', corners: cornersOfBbox([12, 45, 13, 46]), opacity: 1, visible: true };
    const file = { ...serializeProject('site'), imageOverlays: [{ ...overlay, attachmentId: 'attachment-1' }] };

    expect(parseProject(JSON.stringify(file)).imageOverlays).toEqual([overlay]);
  });

  it('reads a project file written before image overlays existed', () => {
    const { imageOverlays: _dropped, ...older } = serializeProject('older');
    expect(parseProject(JSON.stringify(older)).imageOverlays).toEqual([]);
  });

  describe('3D model layers', () => {
    const MODEL = { id: 'a1b2', name: 'tower.ifc', url: '/tiles/v1/assets/a1b2/tileset.json', visible: false };

    it('come back with their url and visibility', () => {
      useTiles3dLayerStore.getState().putLayer(MODEL);

      const saved = JSON.stringify(serializeProject('tower'));
      resetStores();
      applyProject(parseProject(saved));
      flushCameraPoll();

      expect(useTiles3dLayerStore.getState().layers).toEqual([MODEL]);
    });

    it('come back with the style of a voxel grid', () => {
      const grid = {
        ...MODEL,
        voxelStyle: { variable: 'salinity', minimum: 34, maximum: 36, ramp: 'plasma' as const },
      };
      useTiles3dLayerStore.getState().putLayer(grid);

      const saved = JSON.stringify(serializeProject('ocean'));
      resetStores();
      applyProject(parseProject(saved));
      flushCameraPoll();

      expect(useTiles3dLayerStore.getState().layers).toEqual([grid]);
    });

    it('save only the layer, not the loaded primitive', () => {
      useTiles3dLayerStore.getState().putLayer(MODEL);
      useTiles3dLayerStore.getState().setLoaded('a1b2', { name: 'primitive' } as never);

      const saved = JSON.parse(JSON.stringify(serializeProject('tower')));

      expect(saved.tiles3dLayers).toEqual([MODEL]);
      expect(JSON.stringify(saved)).not.toContain('primitive');
    });

    it('replace the model layers already present', () => {
      useTiles3dLayerStore.getState().putLayer({ ...MODEL, id: 'stale' });
      const project = parseProject(JSON.stringify({ ...serializeProject('p'), tiles3dLayers: [MODEL] }));

      applyProject(project);
      flushCameraPoll();

      expect(useTiles3dLayerStore.getState().layers).toEqual([MODEL]);
    });

    it('read as none from a project file written before they were saved', () => {
      const { tiles3dLayers: _dropped, ...older } = serializeProject('older');

      const project = parseProject(JSON.stringify(older));

      expect(project.tiles3dLayers).toEqual([]);
      applyProject(project);
      flushCameraPoll();
      expect(useTiles3dLayerStore.getState().layers).toEqual([]);
    });

    it('are absent from an older project map, which reaches applyProject unparsed', () => {
      const { tiles3dLayers: _dropped, ...older } = serializeProject('older');

      expect(() => applyProject(older)).not.toThrow();
      flushCameraPoll();
      expect(useTiles3dLayerStore.getState().layers).toEqual([]);
    });

    it('refuse a field that is not a list', () => {
      expect(() =>
        parseProject(JSON.stringify({ ...serializeProject('p'), tiles3dLayers: 'tower' })),
      ).toThrow('project file: tiles3dLayers is not a list');
    });
  });

  it('replaces the ogc layers already present', () => {
    useOgcLayerStore.getState().addLayer('stale', 'https://example.org/old', 'xyz');
    const project = parseProject(
      JSON.stringify({
        ...serializeProject('p'),
        ogcLayers: [{ id: 'x', name: 'fresh', url: 'https://example.org/new', type: 'xyz' }],
      }),
    );

    applyProject(project);
    flushCameraPoll();

    expect(useOgcLayerStore.getState().layers.map((l) => l.name)).toEqual(['fresh']);
  });

  it('restores a saved archive under its own id and reads its header again', async () => {
    applyProject(projectWithOgcLayers([savedArchive]));
    await vi.advanceTimersByTimeAsync(4200);

    expect(addRemotePmtiles).toHaveBeenCalledWith(ARCHIVE_URL);
    expect(useOgcLayerStore.getState().layers).toEqual([
      {
        id: 'parcels',
        name: 'Parcels',
        type: 'pmtiles',
        url: ARCHIVE_URL,
        opacity: 0.4,
        pmtiles: ARCHIVE_INFO,
      },
    ]);
  });

  it('restores a server tileset with what it needs to draw, asking nothing', async () => {
    const tileset = {
      id: 'tileset-816fb8d0',
      name: 'plots.geojson',
      type: 'tileset',
      url: '/martin/816fb8d0/{z}/{x}/{y}',
      tileset: { id: '816fb8d0', layers: ['plots'], minZoom: 0, maxZoom: 6 },
    };

    applyProject(projectWithOgcLayers([tileset]));
    await vi.advanceTimersByTimeAsync(4200);

    expect(useOgcLayerStore.getState().layers).toEqual([tileset]);
    expect(addRemotePmtiles).not.toHaveBeenCalled();
  });

  it('restores the rest when one archive cannot be read', async () => {
    vi.mocked(addRemotePmtiles).mockRejectedValueOnce(new Error('404'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    applyProject(
      projectWithOgcLayers([
        savedArchive,
        { id: 'roads', name: 'Roads', url: 'https://example.org/wms', type: 'wms' },
      ]),
    );
    await vi.advanceTimersByTimeAsync(4200);

    const layers = useOgcLayerStore.getState().layers;
    expect(layers.map((l) => l.id)).toEqual(['parcels', 'roads']);
    expect(layers[0].pmtiles).toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('keeps a saved WFS layer able to drop its features again', () => {
    const wfs = useOgcLayerStore
      .getState()
      .addLayer('Buildings', 'https://example.org/wfs', 'wfs');
    useAgentLayerStore.getState().setLayers([{ ...venice, id: wfsAgentLayerId(wfs) }]);

    const saved = JSON.stringify(serializeProject('city'));
    resetStores();
    applyProject(parseProject(saved));
    flushCameraPoll();

    const restored = useOgcLayerStore.getState().layers[0];
    expect(restored.id).toBe(wfs.id);
    expect(useAgentLayerStore.getState().layers).toHaveLength(1);

    useOgcLayerStore.getState().removeLayer(restored.id);
    expect(useAgentLayerStore.getState().layers).toEqual([]);
  });

  it('restores a custom basemap', () => {
    const tiles = { url: 'https://tiles.example.org/{z}/{x}/{y}.png', attr: 'Example' };
    const project = parseProject(
      JSON.stringify({ ...serializeProject('p'), basemap: 'custom', customBasemap: tiles }),
    );

    applyProject(project);
    flushCameraPoll();

    const app = useAppStore.getState();
    expect(app.basemap).toBe('custom');
    expect(app.customBasemap).toEqual(tiles);
  });
});

describe('parseProject', () => {
  it('rejects json that is not a project', () => {
    expect(() => parseProject('{"type":"FeatureCollection","features":[]}')).toThrow(
      /not a Viewtopia project/,
    );
  });

  it('rejects an unsupported schema version', () => {
    expect(() => parseProject('{"app":"viewtopia","schemaVersion":3}')).toThrow(
      /schema version 3/,
    );
  });

  it('migrates a version 1 file to version 2 with no saved model state', () => {
    const { modelStatesByAsset: _absent, ...current } = serializeProject('older');
    const older = { ...current, schemaVersion: 1, agentLayers: [venice] };

    const project = parseProject(JSON.stringify(older));

    expect(project.schemaVersion).toBe(2);
    expect(project.modelStatesByAsset).toEqual({});
    expect(project.agentLayers.map((layer) => layer.id)).toEqual(['venice']);
  });

  it('refuses saved model state that is not keyed by asset id', () => {
    expect(() =>
      parseProject(JSON.stringify({ ...serializeProject('p'), modelStatesByAsset: [] })),
    ).toThrow('project file: modelStatesByAsset is not an object keyed by asset id');
  });

  it('rejects text that is not json', () => {
    expect(() => parseProject('not json at all')).toThrow(/not valid JSON/);
  });

  it('rejects a project with no camera', () => {
    expect(() =>
      parseProject('{"app":"viewtopia","schemaVersion":1,"renderer":"cesium","basemap":"dark"}'),
    ).toThrow(/camera/);
  });

  it('migrates a layer saved with the old choropleth shape', () => {
    const project = parseProject(
      JSON.stringify({
        ...serializeProject('p'),
        agentLayers: [
          {
            id: 'risk',
            name: 'risk',
            color: '#3388ff',
            geojson: { type: 'FeatureCollection', features: [] },
            choropleth: { field: 'risk', breaks: [0, 50], colors: ['#111111', '#222222'] },
          },
        ],
      }),
    );

    expect(project.agentLayers[0].symbology).toMatchObject({
      kind: 'graduated',
      field: 'risk',
      breaks: [0, 50],
      colors: ['#111111', '#222222'],
    });
  });
});

describe('asProject', () => {
  it('passes over geojson so the importer still handles it', () => {
    expect(asProject('{"type":"FeatureCollection","features":[]}')).toBeNull();
    expect(asProject('not json')).toBeNull();
  });

  it('throws on a project it cannot read, rather than falling through', () => {
    expect(() => asProject('{"app":"viewtopia","schemaVersion":3}')).toThrow(/schema version/);
  });
});

describe('serializeProject without a live viewer', () => {
  it('falls back to the shared camera', () => {
    setSharedCamera({ longitude: 12.33, latitude: 45.44, zoom: 5, bearing: 30, pitch: 40 });

    const project = serializeProject('venice');

    expect(project.camera.lng).toBeCloseTo(12.33);
    expect(project.camera.lat).toBeCloseTo(45.44);
    expect(project.camera.height).toBeCloseTo(4e7 / 2 ** 5);
    expect(project.camera.heading).toBe(30);
    expect(project.camera.pitch).toBe(-50);
    expect(project.savedAt).not.toBe('');
  });

  it('round trips the camera back through zoom without drifting', () => {
    setSharedCamera({ longitude: -0.12, latitude: 51.5, zoom: 8, bearing: 0, pitch: 60 });
    const project = serializeProject('london');

    applyProject(parseProject(JSON.stringify(project)));
    flushCameraPoll();

    expect(serializeProject('again').camera.height).toBeCloseTo(project.camera.height, 3);
  });
});
