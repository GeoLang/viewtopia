import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('cesium', async (importOriginal) => ({
  ...(await importOriginal<typeof import('cesium')>()),
  Math: {
    toDegrees: (radians: number) => radians,
    toRadians: (degrees: number) => degrees,
  },
  HeadingPitchRange: class {
    heading: number;
    pitch: number;
    range: number;
    constructor(heading: number, pitch: number, range: number) {
      this.heading = heading;
      this.pitch = pitch;
      this.range = range;
    }
  },
}));
vi.mock('../../src/viewer/registry', () => ({
  getActiveCesiumViewer: vi.fn(() => null),
  getActiveMapLibre: vi.fn(() => null),
  getActiveDeckOverlay: vi.fn(() => null),
}));

// duckdb is mocked at its own boundary, the actions and the stores are real
const { queryMock, queryAsGeoJsonMock, attachCsvMock, attachParquetMock, importVectorMock } =
  vi.hoisted(() => ({
    queryMock: vi.fn(),
    queryAsGeoJsonMock: vi.fn(),
    attachCsvMock: vi.fn(),
    attachParquetMock: vi.fn(),
    importVectorMock: vi.fn(),
  }));
vi.mock('../../src/duckdb', () => ({
  query: queryMock,
  queryAsGeoJson: queryAsGeoJsonMock,
  NoGeometryError: class extends Error {},
}));
vi.mock('../../src/duckdb/loaders', () => ({
  attachCsvUrl: attachCsvMock,
  attachParquetUrl: attachParquetMock,
}));
vi.mock('../../src/duckdb/importVector', () => ({ importVectorFiles: importVectorMock }));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));
vi.mock('../../src/lib/workerCall', async () => (await import('./local-raster-setup')).workerInThisThread());
vi.mock('../../src/overlay/wasm/projicio_wasm', async (original) =>
  (await import('./local-raster-setup')).projicioWasm(original as never),
);

import type { Cesium3DTileset, Viewer } from 'cesium';
import '../../src/actions/data';
import { runViewerAction } from '../../src/actions/dispatch';
import { ActionError, runAction } from '../../src/actions/registry';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { useChatStore } from '../../src/store/chat';
import { useOgcLayerStore } from '../../src/store/ogcLayers';
import { useTiles3dLayerStore } from '../../src/store/tiles3dLayers';
import { useStacStore } from '../../src/features/stac/store';
import { CHAT_TILESET_WAIT_SECONDS } from '../../src/viewer/addTileset';
import { getActiveCesiumViewer } from '../../src/viewer/registry';

const POINTS: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', geometry: { type: 'Point', coordinates: [7.5, 46.5] }, properties: { id: 1 } },
  ],
};

const CATALOG = 'https://example.org/stac/v1';
const COLLECTIONS = `${CATALOG}/collections`;
const ITEMS = `${COLLECTIONS}/sentinel-2-l2a/items`;
const SEARCH = `${CATALOG}/search`;

const ROOT_DOC = {
  id: 'example-stac',
  title: 'Example STAC',
  links: [{ rel: 'data', href: COLLECTIONS }],
};

const COLLECTIONS_DOC = {
  collections: [
    {
      id: 'sentinel-2-l2a',
      title: 'Sentinel-2 L2A',
      links: [{ rel: 'items', href: ITEMS }],
    },
    { id: 'landsat-c2-l2', title: 'Landsat Collection 2', links: [] },
  ],
};

const ITEM_DOC = {
  id: 'S2A_TILE_20240601',
  geometry: null,
  properties: { datetime: '2024-06-01T10:20:30Z' },
  assets: {
    visual: { href: `${CATALOG}/data/visual.tif`, type: 'image/tiff' },
    outline: { href: `${CATALOG}/data/outline.geojson`, type: 'application/geo+json' },
    metadata: { href: `${CATALOG}/data/metadata.xml`, type: 'application/xml' },
  },
};

const ITEMS_DOC = { type: 'FeatureCollection', features: [ITEM_DOC], links: [] };

const WFS_URL = 'https://example.org/geoserver/wfs';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** Every URL the STAC and service actions reach for, plus the imported file. */
function serve(url: string): Response {
  if (url === CATALOG) return jsonResponse(ROOT_DOC);
  if (url === COLLECTIONS) return jsonResponse(COLLECTIONS_DOC);
  if (url.startsWith(ITEMS) || url.startsWith(SEARCH)) return jsonResponse(ITEMS_DOC);
  if (url.endsWith('outline.geojson')) return jsonResponse(POINTS);
  if (url.startsWith(WFS_URL)) return jsonResponse(POINTS);
  if (url.endsWith('roads.geojson')) return jsonResponse(POINTS);
  if (url.endsWith('heights.tif')) return new Response(readFileSync('tests/fixtures/raster/heights-utm32.tif'));
  if (url.endsWith('download?id=7')) return jsonResponse(POINTS);
  return jsonResponse({ message: 'not here' }, 404);
}

let fetchMock: ReturnType<typeof vi.fn>;

/** The URLs the action asked for, in order. */
const requested = (): string[] => fetchMock.mock.calls.map(([url]) => String(url));

const layerNames = (): string[] => useAgentLayerStore.getState().layers.map((layer) => layer.name);

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  fetchMock = vi.fn(async (url: string) => serve(String(url)));
  vi.stubGlobal('fetch', fetchMock);
  useAgentLayerStore.setState({ layers: [], rasterLayers: [], markers: [], generation: 0 });
  useOgcLayerStore.setState({ layers: [] });
  useTiles3dLayerStore.setState({ layers: [], loaded: {} });
  useStacStore.setState({ favorites: [], rasterToolsAddress: '' });
  useChatStore.setState({ sessions: [], activeSessionId: null, followUp: null, followUpCount: 0 });
});

describe('data.import_url', () => {
  it('fetches the file and draws it as a layer', async () => {
    const result = await runAction('data.import_url', {
      url: 'https://example.org/data/roads.geojson',
    });

    expect(requested()).toEqual(['https://example.org/data/roads.geojson']);
    expect(layerNames()).toEqual(['roads.geojson']);
    expect(useAgentLayerStore.getState().layers[0].geojson.features).toHaveLength(1);
    expect(result.text).toBe('roads.geojson: 1 features');
  });

  it('draws a GeoTIFF as a raster layer', async () => {
    const result = await runAction('data.import_url', { url: 'https://example.org/data/heights.tif' });

    const layers = useOgcLayerStore.getState().layers;
    expect(layers.map((layer) => [layer.name, layer.type])).toEqual([['heights', 'local-raster']]);
    expect(result.text).toBe('heights.tif: 96 x 64 cells, 1 band');
  });

  it('names the file from the given name and format when the URL carries neither', async () => {
    await runAction('data.import_url', {
      url: 'https://example.org/data/download?id=7',
      layer_name: 'roads',
      format: '.geojson',
    });

    expect(layerNames()).toEqual(['roads.geojson']);
  });

  it('reads the format from the URL when the layer has a name of its own', async () => {
    const result = await runAction('data.import_url', {
      url: 'https://example.org/data/roads.geojson',
      layer_name: 'Ward 2.5 roads',
    });

    expect(layerNames()).toEqual(['Ward 2.5 roads.geojson']);
    expect(result.text).toBe('Ward 2.5 roads.geojson: 1 features');
  });

  it('refuses a format the importer does not read', async () => {
    await expect(
      runAction('data.import_url', { url: 'https://example.org/x.geojson', format: '.docx' }),
    ).rejects.toThrow('format must be one of');
  });

  it('reports a URL that will not answer, and draws nothing', async () => {
    await expect(
      runAction('data.import_url', { url: 'https://example.org/missing.geojson' }),
    ).rejects.toThrow('answered HTTP 404');
    expect(layerNames()).toEqual([]);
  });
});

describe('data.add_service', () => {
  it('adds a tile service without asking it anything', async () => {
    const result = await runAction('data.add_service', {
      type: 'xyz',
      url: 'https://example.org/{z}/{x}/{y}.png',
      layer_name: 'Imagery',
    });

    const layers = useOgcLayerStore.getState().layers;
    expect(layers.map((layer) => [layer.name, layer.type])).toEqual([['Imagery', 'xyz']]);
    expect(result.text).toBe('Added Imagery');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('loads a WFS service into the layers and counts its features', async () => {
    const result = await runAction('data.add_service', {
      type: 'wfs',
      url: WFS_URL,
      layer_name: 'Parcels',
    });

    expect(requested()[0]).toContain('request=GetFeature');
    expect(layerNames()).toEqual(['Parcels']);
    expect(result.text).toBe('Parcels: 1 features');
  });

  it('takes a WFS service back off when the request fails', async () => {
    await expect(
      runAction('data.add_service', {
        type: 'wfs',
        url: 'https://example.org/absent',
        layer_name: 'Nothing',
      }),
    ).rejects.toThrow('WFS returned 404');

    expect(useOgcLayerStore.getState().layers).toEqual([]);
    expect(layerNames()).toEqual([]);
  });

  it('refuses a service kind nobody can add by URL', async () => {
    await expect(
      runAction('data.add_service', { type: 'tileset', url: WFS_URL, layer_name: 'Built' }),
    ).rejects.toThrow('type must be one of');
  });

  it('adds hosted imagery from a /tiles/ template with its braces intact', async () => {
    const template = '/tiles/v1/assets/3f1c/imagery/{z}/{x}/{y}.png';

    await runAction('data.add_service', { type: 'xyz', url: template, layer_name: 'Ortho' });

    const layers = useOgcLayerStore.getState().layers;
    expect(layers.map((layer) => layer.url)).toEqual([`${window.location.origin}${template}`]);
  });
});

describe('data.add_tileset', () => {
  const TILESET_URL = 'https://example.org/tiles/quarry/tileset.json';
  const DRAWN = { root: 'loaded', boundingSphere: { radius: 10 } } as unknown as Cesium3DTileset;
  const MILLISECONDS_PER_SECOND = 1000;
  const CHAT_WAIT_MS = CHAT_TILESET_WAIT_SECONDS * MILLISECONDS_PER_SECOND;

  function fakeGlobe() {
    return {
      flownTo: [] as unknown[],
      camera: { heading: 0 },
      async flyTo(tileset: unknown) {
        this.flownTo.push(tileset);
      },
    };
  }

  function onTheGlobe(): ReturnType<typeof fakeGlobe> {
    const globe = fakeGlobe();
    vi.mocked(getActiveCesiumViewer).mockReturnValue(globe as unknown as Viewer);
    return globe;
  }

  afterEach(() => {
    vi.mocked(getActiveCesiumViewer).mockReturnValue(null);
  });

  it('puts the tileset in the layers and flies the camera to it', async () => {
    const globe = onTheGlobe();

    const running = runAction('data.add_tileset', { url: TILESET_URL, layer_name: 'Quarry' });
    await vi.waitFor(() => expect(useTiles3dLayerStore.getState().layers).toHaveLength(1));
    const layer = useTiles3dLayerStore.getState().layers[0];
    useTiles3dLayerStore.getState().setLoaded(layer.id, DRAWN);
    const result = await running;

    expect([layer.name, layer.url, layer.visible]).toEqual(['Quarry', TILESET_URL, true]);
    expect(globe.flownTo).toEqual([DRAWN]);
    expect(result.text).toBe('Quarry is on the globe and the camera is looking at it.');
  });

  it('names the layer Tileset when the call does not name it', async () => {
    onTheGlobe();

    const running = runAction('data.add_tileset', { url: TILESET_URL });
    await vi.waitFor(() => expect(useTiles3dLayerStore.getState().layers).toHaveLength(1));
    const layer = useTiles3dLayerStore.getState().layers[0];
    useTiles3dLayerStore.getState().setLoaded(layer.id, DRAWN);

    expect((await running).text).toContain('Tileset is on the globe');
    expect(layer.name).toBe('Tileset');
  });

  it('stops waiting for the tiles once the chat wait is up, leaving the layer row loading', async () => {
    onTheGlobe();
    vi.useFakeTimers();

    const running = runAction('data.add_tileset', { url: TILESET_URL, layer_name: 'Quarry' });
    const refused = expect(running).rejects.toThrow(
      `Quarry has not drawn within ${CHAT_TILESET_WAIT_SECONDS} seconds and is still loading in the layer list`,
    );
    await vi.advanceTimersByTimeAsync(CHAT_WAIT_MS);
    await refused;

    expect(useTiles3dLayerStore.getState().layers.map((layer) => layer.name)).toEqual(['Quarry']);
    vi.useRealTimers();
  });

  it('is still waiting a second before the chat wait is up', async () => {
    onTheGlobe();
    vi.useFakeTimers();
    const settled = vi.fn();

    const running = runAction('data.add_tileset', { url: TILESET_URL }).catch(settled);
    await vi.advanceTimersByTimeAsync(CHAT_WAIT_MS - MILLISECONDS_PER_SECOND);
    expect(settled).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(MILLISECONDS_PER_SECOND);
    await running;
    expect(settled).toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('refuses to add a tileset when no globe is on screen', async () => {
    await expect(runAction('data.add_tileset', { url: TILESET_URL })).rejects.toThrow(
      'there is no Cesium globe on screen',
    );
    expect(useTiles3dLayerStore.getState().layers).toEqual([]);
  });

  it('refuses a call with no URL', async () => {
    onTheGlobe();
    await expect(runAction('data.add_tileset', { layer_name: 'Quarry' })).rejects.toThrow('url is required');
    expect(useTiles3dLayerStore.getState().layers).toEqual([]);
  });
});

describe('data.export', () => {
  it('writes the named layer out as a download', async () => {
    useAgentLayerStore.setState({
      layers: [{ id: 'layer-1', name: 'Roads', geojson: POINTS }],
    });
    URL.createObjectURL = vi.fn().mockReturnValue('blob:export');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const result = await runAction('data.export', { layer: 'Roads', format: 'geojson' });

    expect(click).toHaveBeenCalled();
    expect(result.text).toMatch(/^Downloaded Roads as roads\.geojson, \d+ bytes\.$/);
    click.mockRestore();
  });

  it('names the layers when none of them matches', async () => {
    useAgentLayerStore.setState({ layers: [{ id: 'layer-1', name: 'Roads', geojson: POINTS }] });

    await expect(runAction('data.export', { layer: 'Rivers' })).rejects.toThrow(
      'no layer matches "Rivers". Known layers: Roads',
    );
  });
});

describe('stac.search', () => {
  it('lists the items and what each asset can become', async () => {
    const result = await runAction('stac.search', {
      catalog: CATALOG,
      collection: 'sentinel-2-l2a',
      bbox: '7,46,8,47',
      limit: 5,
    });

    expect(requested()).toEqual([CATALOG, COLLECTIONS, `${ITEMS}?limit=5&bbox=7%2C46%2C8%2C47`]);
    expect(result.text).toBe(
      '1 items in Sentinel-2 L2A.\nS2A_TILE_20240601, 2024-06-01, visual (raster), outline (geojson)',
    );
  });

  it('searches the current view when no box is given', async () => {
    await runAction('stac.search', { catalog: CATALOG, collection: 'Sentinel' });

    expect(requested()[2]).toMatch(/limit=20&bbox=-?\d/);
  });

  it('refuses a bbox that is not four numbers', async () => {
    await expect(
      runAction('stac.search', { catalog: CATALOG, collection: 'Sentinel', bbox: '7,46' }),
    ).rejects.toThrow(ActionError);
  });

  it('names the collections when none of them matches', async () => {
    await expect(
      runAction('stac.search', { catalog: CATALOG, collection: 'modis' }),
    ).rejects.toThrow('no collection matches "modis"');
  });
});

describe('stac.add_asset', () => {
  it('adds a geojson asset as a layer', async () => {
    const result = await runAction('stac.add_asset', {
      catalog: CATALOG,
      item: 'S2A_TILE_20240601',
      asset: 'outline',
    });

    expect(layerNames()).toEqual(['S2A_TILE_20240601 outline']);
    expect(result.text).toBe('S2A_TILE_20240601 outline: 1 features');
  });

  it('hands a raster asset to the Raster tools panel', async () => {
    const result = await runAction('stac.add_asset', {
      catalog: CATALOG,
      item: 'S2A_TILE_20240601',
      asset: 'visual',
    });

    expect(useStacStore.getState().rasterToolsAddress).toBe(`${CATALOG}/data/visual.tif`);
    expect(result.text).toContain('Raster tools');
  });

  it('refuses an asset the viewer cannot draw', async () => {
    await expect(
      runAction('stac.add_asset', {
        catalog: CATALOG,
        item: 'S2A_TILE_20240601',
        asset: 'metadata',
      }),
    ).rejects.toThrow('cannot draw this asset');
  });

  it('lists the keys when the item carries no such asset', async () => {
    await expect(
      runAction('stac.add_asset', { catalog: CATALOG, item: 'S2A_TILE_20240601', asset: 'nir' }),
    ).rejects.toThrow('It carries: visual, outline, metadata');
  });
});

describe('data.add_geojson', () => {
  const TRIANGLE = {
    type: 'Polygon',
    coordinates: [
      [
        [7.41, 43.72],
        [7.44, 43.72],
        [7.42, 43.75],
        [7.41, 43.72],
      ],
    ],
  };

  it('draws a bare geometry under the name it was given', async () => {
    const result = await runAction('data.add_geojson', {
      geojson: TRIANGLE,
      layer_name: 'Survey area',
    });

    expect(layerNames()).toEqual(['Survey area']);
    expect(result.text).toBe('Drew 1 features as "Survey area".');
  });

  it('takes a whole FeatureCollection', async () => {
    await runAction('data.add_geojson', {
      geojson: {
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', geometry: TRIANGLE, properties: {} },
          { type: 'Feature', geometry: TRIANGLE, properties: {} },
        ],
      },
      layer_name: 'Two areas',
    });

    expect(useAgentLayerStore.getState().layers[0].geojson.features).toHaveLength(2);
  });

  it('counts only the features it drew, and fails when it drew none', async () => {
    const metres = { type: 'Feature', geometry: { type: 'Point', coordinates: [630644, 4834275] }, properties: {} };
    const degrees = { type: 'Feature', geometry: TRIANGLE, properties: {} };

    const result = await runAction('data.add_geojson', {
      geojson: { type: 'FeatureCollection', features: [degrees, metres] },
      layer_name: 'Sites',
    });
    expect(result.text).toBe(
      'Drew 1 features as "Sites", 1 feature with no valid longitude and latitude left out.',
    );

    await expect(runAction('data.add_geojson', { geojson: metres })).rejects.toThrow(
      'no feature has a valid longitude and latitude',
    );
    expect(layerNames()).toEqual(['Sites']);
  });

  it('refuses something that is not GeoJSON', async () => {
    await expect(runAction('data.add_geojson', { geojson: { hello: 'world' } })).rejects.toThrow(
      ActionError,
    );
    expect(layerNames()).toEqual([]);
  });
});

describe('sql.attach_url', () => {
  it('attaches a parquet URL under a name read from the file', async () => {
    const url = 'https://example.com/data/trip data.parquet?token=abc';

    const result = await runAction('sql.attach_url', { url });

    expect(attachParquetMock).toHaveBeenCalledWith('trip_data', url);
    expect(result.text).toBe('Attached, query it as trip_data.');
  });

  it('takes the format and the name from the arguments', async () => {
    await runAction('sql.attach_url', {
      url: 'https://example.com/export',
      table_name: 'Trips 2026',
      format: 'csv',
    });

    expect(attachCsvMock).toHaveBeenCalledWith('trips_2026', 'https://example.com/export');
  });

  it('refuses a URL that names neither format', async () => {
    await expect(
      runAction('sql.attach_url', { url: 'https://example.com/data.json' }),
    ).rejects.toThrow('.parquet or .csv');
    expect(attachCsvMock).not.toHaveBeenCalled();
    expect(attachParquetMock).not.toHaveBeenCalled();
  });
});

describe('the URL scheme check', () => {
  const REFUSAL = /is not a full URL|opens http and https/;

  /** The shapes an action refuses, each carrying a path that action would take. */
  function refused(fileName: string): [string, string][] {
    return [
      ['a javascript: URL', `javascript:fetch("https://elsewhere.example/${fileName}")`],
      ['a data: URL', `data:text/plain,${fileName}`],
      ['a path relative to the app', `/data/${fileName}`],
      ['a host with no scheme', `example.org/data/${fileName}`],
    ];
  }

  describe('data.import_url', () => {
    it('imports an https URL', async () => {
      await runAction('data.import_url', { url: 'https://example.org/data/roads.geojson' });

      expect(requested()).toEqual(['https://example.org/data/roads.geojson']);
      expect(layerNames()).toEqual(['roads.geojson']);
    });

    for (const [shape, url] of refused('roads.geojson')) {
      it(`refuses ${shape}`, async () => {
        await expect(runAction('data.import_url', { url })).rejects.toThrow(REFUSAL);

        expect(fetchMock).not.toHaveBeenCalled();
        expect(layerNames()).toEqual([]);
      });
    }
  });

  describe('data.add_service', () => {
    it('adds a service at an https URL', async () => {
      await runAction('data.add_service', { type: 'wfs', url: WFS_URL, layer_name: 'Parcels' });

      expect(requested()[0]).toContain(WFS_URL);
      expect(layerNames()).toEqual(['Parcels']);
    });

    for (const [shape, url] of refused('wfs')) {
      it(`refuses ${shape}`, async () => {
        await expect(
          runAction('data.add_service', { type: 'wfs', url, layer_name: 'Parcels' }),
        ).rejects.toThrow(REFUSAL);

        expect(fetchMock).not.toHaveBeenCalled();
        expect(useOgcLayerStore.getState().layers).toEqual([]);
      });
    }
  });

  describe('data.add_tileset', () => {
    const DRAWN = { root: 'loaded', boundingSphere: { radius: 10 } } as unknown as Cesium3DTileset;

    beforeEach(() => {
      const globe = { flyTo: async () => {}, camera: { heading: 0 } };
      vi.mocked(getActiveCesiumViewer).mockReturnValue(globe as unknown as Viewer);
    });

    afterEach(() => {
      vi.mocked(getActiveCesiumViewer).mockReturnValue(null);
    });

    it('loads a tileset at an https URL', async () => {
      const url = 'https://example.org/tiles/quarry/tileset.json';

      const running = runAction('data.add_tileset', { url, layer_name: 'Quarry' });
      await vi.waitFor(() => expect(useTiles3dLayerStore.getState().layers).toHaveLength(1));
      const layer = useTiles3dLayerStore.getState().layers[0];
      useTiles3dLayerStore.getState().setLoaded(layer.id, DRAWN);
      await running;

      expect(layer.url).toBe(url);
    });

    for (const [shape, url] of refused('tileset.json')) {
      it(`refuses ${shape}`, async () => {
        await expect(runAction('data.add_tileset', { url, layer_name: 'Quarry' })).rejects.toThrow(
          REFUSAL,
        );

        expect(useTiles3dLayerStore.getState().layers).toEqual([]);
      });
    }

    it('loads a hosted asset from a /tiles/ path on the app origin', async () => {
      const path = '/tiles/v1/assets/3f1c/tileset.json';

      const running = runAction('data.add_tileset', { url: path, layer_name: 'Quarry' });
      await vi.waitFor(() => expect(useTiles3dLayerStore.getState().layers).toHaveLength(1));
      const layer = useTiles3dLayerStore.getState().layers[0];
      useTiles3dLayerStore.getState().setLoaded(layer.id, DRAWN);
      await running;

      expect(layer.url).toBe(`${window.location.origin}${path}`);
    });

    it('refuses a /tiles/ path that climbs out of /tiles/', async () => {
      await expect(
        runAction('data.add_tileset', { url: '/tiles/../data/tileset.json', layer_name: 'Quarry' }),
      ).rejects.toThrow(/leaves \/tiles\//);

      expect(useTiles3dLayerStore.getState().layers).toEqual([]);
    });

    it.each([
      '/tiles/..%2fdata/tileset.json',
      '/tiles/..%2Fdata/tileset.json',
      '/tiles/%2e%2e/data/tileset.json',
      '/tiles/%2E%2E%2Fdata/tileset.json',
      '/tiles/%252e%252e/data/tileset.json',
      '/tiles/..%252fdata/tileset.json',
      '/tiles/..%5cdata/tileset.json',
      '/tiles/..\\data/tileset.json',
      '/tiles/v1\\tileset.json',
    ])('refuses the encoded traversal or backslash in %s', async (url) => {
      await expect(
        runAction('data.add_tileset', { url, layer_name: 'Quarry' }),
      ).rejects.toThrow(/encoded dot or slash or a backslash/);

      expect(useTiles3dLayerStore.getState().layers).toEqual([]);
    });
  });

  describe('sql.attach_url', () => {
    it('attaches an https URL', async () => {
      const url = 'https://example.org/data/trips.parquet';

      await runAction('sql.attach_url', { url });

      expect(attachParquetMock).toHaveBeenCalledWith('trips', url);
    });

    for (const [shape, url] of refused('trips.parquet')) {
      it(`refuses ${shape}`, async () => {
        await expect(runAction('sql.attach_url', { url })).rejects.toThrow(REFUSAL);

        expect(attachParquetMock).not.toHaveBeenCalled();
        expect(attachCsvMock).not.toHaveBeenCalled();
      });
    }
  });

  describe('the STAC actions', () => {
    it('reads a catalog at an https URL', async () => {
      await runAction('stac.search', { catalog: CATALOG, collection: 'sentinel-2-l2a' });

      expect(requested()[0]).toBe(CATALOG);
    });

    for (const [shape, url] of refused('stac/v1')) {
      it(`stac.search refuses ${shape}`, async () => {
        await expect(
          runAction('stac.search', { catalog: url, collection: 'sentinel-2-l2a' }),
        ).rejects.toThrow(REFUSAL);

        expect(fetchMock).not.toHaveBeenCalled();
      });

      it(`stac.add_asset refuses ${shape}`, async () => {
        await expect(
          runAction('stac.add_asset', {
            catalog: url,
            item: 'S2A_TILE_20240601',
            asset: 'outline',
          }),
        ).rejects.toThrow(REFUSAL);

        expect(fetchMock).not.toHaveBeenCalled();
      });
    }
  });
});

describe('the chat running these actions', () => {
  const notices = (): string[] =>
    useChatStore
      .getState()
      .activeMessages()
      .map((message) => message.content);

  it('posts what an import did', async () => {
    await runViewerAction({
      name: 'data.import_url',
      args: { url: 'https://example.org/data/roads.geojson' },
    });

    expect(layerNames()).toEqual(['roads.geojson']);
    expect(notices()).toEqual(['roads.geojson: 1 features']);
  });

  it('sends a reading action\'s result back to the model as the next turn', async () => {
    await runViewerAction({
      name: 'stac.search',
      args: { catalog: CATALOG, collection: 'sentinel-2-l2a', bbox: '7,46,8,47', limit: 5 },
    });

    expect(useChatStore.getState().followUp).toBe(
      'Result of stac.search: 1 items in Sentinel-2 L2A.\n' +
        'S2A_TILE_20240601, 2024-06-01, visual (raster), outline (geojson)',
    );
  });
});
