import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { drawnDirectlyAs, filteredRows, listService, type ServiceRow } from '../../src/features/dataSources/serviceListing';
import { addOgcService } from '../../src/features/dataSources/ogcService';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { rasterTileTemplate, useOgcLayerStore } from '../../src/store/ogcLayers';

const capabilities = (name: string) => readFileSync(`tests/unit/fixtures/capabilities/${name}.xml`, 'utf8');
const requests: URL[] = [];

function serve(answer: (url: URL) => string | object | undefined) {
  vi.stubGlobal('fetch', async (address: string) => {
    const url = new URL(address);
    requests.push(url);
    const body = answer(url);
    if (body === undefined) return new Response('missing', { status: 404 });
    return typeof body === 'string' ? new Response(body) : Response.json(body);
  });
}

const asked = (url: URL, name: string) => url.searchParams.get(name);
const rowNamed = (rows: ServiceRow[], name: string) => {
  const row = rows.find((candidate) => candidate.name === name);
  if (!row) throw new Error(`no row ${name}`);
  return row;
};
async function add({ action }: ServiceRow): Promise<string> {
  if (!('addToMap' in action)) throw new Error('the row has no Add');
  return action.addToMap();
}
const point = (id: number) => ({ type: 'Feature', id: `f.${id}`, geometry: { type: 'Point', coordinates: [4.9, 52.4] }, properties: {} });
const collection = (features: object[]) => ({ type: 'FeatureCollection', features });

beforeEach(() => {
  requests.length = 0;
  useAgentLayerStore.setState({ layers: [] });
  useOgcLayerStore.setState({ layers: [] });
});
afterEach(() => vi.unstubAllGlobals());

describe('the type of a pasted address', () => {
  it.each([
    ['https://a.example/{z}/{x}/{y}.png', 'xyz'],
    ['https://a.example/{TileMatrix}/{TileRow}/{TileCol}.png', 'wmts'],
    ['https://a.example/city.pmtiles', 'pmtiles'],
    ['https://a.example/service?LAYERS=roads', 'wms'],
    ['https://a.example/wfs?typeNames=roads', 'wfs'],
    ['https://a.example/wfs?layers=roads', 'wfs'],
    ['https://a.example/wms', null],
    ['https://a.example/arcgis/rest/services', null],
  ])('of %s is %s', (address, type) => {
    expect(drawnDirectlyAs(address)).toBe(type);
  });
});

describe('a WMS', () => {
  it('lists its layers and adds one by its name', async () => {
    serve(() => capabilities('wms'));
    const { title, rows } = await listService('https://ows.terrestris.de/osm/service?service=WMS&request=GetCapabilities&map=osm');
    expect(title).toBe('OpenStreetMap WMS');
    expect(rows).toHaveLength(11);
    await add(rowNamed(rows, 'TOPO-WMS'));
    const [layer] = useOgcLayerStore.getState().layers;
    expect(layer).toMatchObject({ name: 'Topographic WMS - by terrestris', type: 'wms', bounds: [-180, expect.any(Number), 180, expect.any(Number)] });
    const tile = new URL(rasterTileTemplate(layer));
    expect([asked(tile, 'layers'), asked(tile, 'map'), asked(tile, 'request')]).toEqual(['TOPO-WMS', 'osm', 'GetMap']);
    expect([asked(tile, 'version'), asked(tile, 'crs'), asked(tile, 'srs')]).toEqual(['1.3.0', 'EPSG:3857', null]);
  });

  it('shows a layer without web Mercator with the reason, below the others', async () => {
    serve(
      () => `<WMT_MS_Capabilities version="1.1.1"><Capability><Layer><Title>Town</Title>
        <Layer><Name>local</Name><Title>Local</Title><SRS>EPSG:28992</SRS></Layer>
        <Layer><Title>Water</Title><SRS>EPSG:4326 EPSG:3857</SRS><Layer><Name>rivers</Name><Title>Rivers</Title></Layer></Layer>
      </Layer></Capability></WMT_MS_Capabilities>`,
    );
    const { rows } = await listService('https://town.example/wms');
    expect(rows.map(({ name, group }) => [name, group])).toEqual([['rivers', 'Water'], ['local', null]]);
    await add(rows[0]);
    expect(asked(new URL(rasterTileTemplate(useOgcLayerStore.getState().layers[0])), 'version')).toBe('1.1.1');
    expect(rows[1].action).toEqual({ notDrawable: expect.stringContaining('EPSG:3857') });
  });
});

describe('a WMTS', () => {
  it('adds a layer of a service with request parameters, and shows one in another system with the reason', async () => {
    serve(() => capabilities('wmts-parameters'));
    const { rows } = await listService('https://data.geopf.fr/wmts');
    expect(rows.map(({ action }) => 'notDrawable' in action && action.notDrawable)).toEqual([false, expect.stringContaining('EPSG:2154')]);
    await add(rows[0]);
    const [layer] = useOgcLayerStore.getState().layers;
    expect(layer).toMatchObject({ name: 'Plan IGN', attribution: 'IGN', tileZooms: { lowest: 0, highest: 19 } });
    const template = rasterTileTemplate(layer);
    expect(template).toMatch(/&tilematrix=\{z\}&tilerow=\{y\}&tilecol=\{x\}$/);
    const tile = new URL(template);
    expect(['layer', 'style', 'format', 'tilematrixset'].map((name) => asked(tile, name))).toEqual([
      'GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2',
      'normal',
      'image/png',
      'PM_0_19',
    ]);
  });

  it('fills the style and the date of a tile address, and does not offer vector tiles', async () => {
    serve(() => capabilities('wmts-paths'));
    const { rows } = await listService('https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/WMTSCapabilities.xml');
    expect(requests[0].search).toBe('');
    expect(rows[1].action).toEqual({ notDrawable: expect.stringContaining('vector-tile') });
    await add(rows[0]);
    const [layer] = useOgcLayerStore.getState().layers;
    expect(layer.tileZooms).toEqual({ lowest: 0, highest: 9 });
    expect(rasterTileTemplate(layer)).toBe(
      'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_TrueColor/default/2026-12-02/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpeg',
    );
  });
});

describe('a WFS', () => {
  const hits = (count: number) => `<wfs:FeatureCollection xmlns:wfs="http://www.opengis.net/wfs/2.0" numberMatched="${count}" numberReturned="0"/>`;

  function serveBuildings({ total, inView }: { total: number; inView: number }) {
    serve((url) => {
      if (asked(url, 'request') === 'GetCapabilities') return capabilities('wfs');
      if (asked(url, 'resulttype') === 'hits') return hits(asked(url, 'bbox') ? inView : total);
      const start = Number(asked(url, 'startindex') ?? 0);
      return collection([start, start + 1].map(point));
    });
  }
  const addBuildings = async () => add(rowNamed((await listService('https://service.pdok.nl/lv/bag/wfs/v2_0')).rows, 'bag:pand'));
  const featureRequests = () => requests.filter((url) => asked(url, 'request') === 'GetFeature' && !asked(url, 'resulttype'));

  it('adds every feature of a service that answers in pages', async () => {
    serveBuildings({ total: 4, inView: 0 });
    expect(await addBuildings()).toBe('pand: 4 features');
    expect(featureRequests().map((url) => asked(url, 'startindex'))).toEqual([null, '2']);
    expect(asked(featureRequests()[0], 'srsname')).toBe('EPSG:4326');
    expect(requests.filter((url) => asked(url, 'resulttype')).map((url) => asked(url, 'srsname'))).toEqual([null]);
    expect(useAgentLayerStore.getState().layers).toMatchObject([{ name: 'pand', attribution: 'PDOK' }]);
    expect(useAgentLayerStore.getState().layers[0].geojson.features).toHaveLength(4);
  });

  it('adds the features inside the map view of a large layer, and says so', async () => {
    serveBuildings({ total: 11_475_177, inView: 2 });
    expect(await addBuildings()).toBe('pand: 2 features. Only the features inside the map view were added, the dataset has 11,475,177.');
    expect(asked(featureRequests()[0], 'bbox')).toMatch(/,urn:ogc:def:crs:EPSG::4326$/);
  });

  it('asks for a closer view when the view has too many features, and adds nothing', async () => {
    serveBuildings({ total: 11_475_177, inView: 60_000 });
    await expect(addBuildings()).rejects.toThrow('11,475,177 features, and at most 50,000 are drawn. The map view has 60,000 of them: zoom in');
    expect(featureRequests()).toEqual([]);
    expect(useOgcLayerStore.getState().layers).toEqual([]);
  });

  it('does not repeat features when the server ignores the start of a page', async () => {
    serve((url) => (asked(url, 'resulttype') ? hits(10) : collection([point(0)])));
    await expect(addOgcService('roads', 'https://town.example/wfs?typeNames=roads', 'wfs')).rejects.toThrow('only 1 of its 10 features');
  });

  it('says how many features the service counts when it gives fewer', async () => {
    serve((url) => (asked(url, 'resulttype') ? hits(3) : collection(asked(url, 'startindex') ? [] : [0, 1].map(point))));
    expect(await addOgcService('roads', 'https://town.example/wfs?typeNames=roads', 'wfs')).toBe('roads: 2 features of the 3 the service counts');
  });

  it('reads no more than the count of a pasted address', async () => {
    serve(() => collection([point(0)]));
    expect(await addOgcService('roads', 'https://town.example/wfs?typeNames=roads&count=1', 'wfs')).toBe('roads: 1 features');
    expect(requests).toHaveLength(1);
  });
});

describe('an ArcGIS server', () => {
  const root = 'https://gis.town.example/arcgis/rest/services';

  it('opens folders and services, and shows services it cannot read with the reason', async () => {
    serve(() => ({ folders: ['basemap'], services: [{ name: 'Trees', type: 'FeatureServer' }, { name: 'Routing', type: 'GPServer' }] }));
    const { rows } = await listService(root);
    expect(rows.map(({ title, action }) => [title, action])).toEqual([
      ['basemap', { opensAddress: `${root}/basemap` }],
      ['Trees', { opensAddress: `${root}/Trees/FeatureServer` }],
      ['Routing', { notDrawable: 'Services of the type GPServer are not read.' }],
    ]);
  });

  it('adds a layer in a group, and only the part in view when it is large', async () => {
    serve((url) => {
      if (url.pathname.endsWith('/MapServer')) {
        return {
          capabilities: 'Map,Query,Data',
          layers: [
            { id: 0, name: 'Nature', type: 'Group Layer', parentLayerId: -1 },
            { id: 1, name: 'Trees', type: 'Feature Layer', parentLayerId: 0 },
            { id: 2, name: 'Photo', type: 'Raster Layer', parentLayerId: -1 },
          ],
        };
      }
      if (asked(url, 'returnCountOnly')) return { count: asked(url, 'geometry') ? 1 : 80_000 };
      return url.pathname.endsWith('/query') ? collection([point(0)]) : { copyrightText: 'Parks office' };
    });
    const { rows } = await listService(`${root}/Nature/MapServer`);
    expect(rows.map(({ title, group }) => [title, group])).toEqual([['Trees', 'Nature'], ['Photo', null]]);
    expect(await add(rows[0])).toContain('Trees: 1 features. Only the features inside the map view were added, the dataset has 80,000.');
    expect(useAgentLayerStore.getState().layers).toMatchObject([{ name: 'Trees', attribution: 'Parks office' }]);
  });

  it('adds the tiles of a cached map', async () => {
    const origin = { x: -20037508.342787, y: 20037508.342787 };
    const lods = [{ level: 0, resolution: 156543.033928 }, { level: 1, resolution: 78271.516964 }];
    serve(() => ({
      capabilities: 'Map',
      copyrightText: 'City',
      singleFusedMapCache: true,
      fullExtent: { xmin: -8869931, ymin: 5395816, xmax: -8802055, ymax: 5451532, spatialReference: { wkid: 102100, latestWkid: 3857 } },
      tileInfo: { rows: 256, cols: 256, origin, spatialReference: { wkid: 102100, latestWkid: 3857 }, lods },
      layers: [{ id: 0, name: 'Streets', type: 'Feature Layer' }],
    }));
    const { rows } = await listService(`${root}/topo/MapServer`);
    expect(rows[1].action).toEqual({ notDrawable: 'The service does not let its features be read.' });
    await add(rows[0]);
    const [layer] = useOgcLayerStore.getState().layers;
    expect(layer).toMatchObject({ type: 'xyz', url: `${root}/topo/MapServer/tile/{z}/{y}/{x}`, attribution: 'City', tileZooms: { lowest: 0, highest: 1 } });
    expect(layer.bounds?.map(Math.round)).toEqual([-80, 44, -79, 44]);
  });
});

it('asks for every type at an address that names none, and lists all that answer', async () => {
  serve((url) => ({ WMS: capabilities('wms'), WFS: capabilities('wfs') })[asked(url, 'service') ?? '']);
  const { rows } = await listService('https://town.example/geoserver/ows');
  expect(new Set(rows.map(({ kind }) => kind))).toEqual(new Set(['WMS', 'WFS']));
});

it('gives the reason of a service that refuses', async () => {
  serve(() => '<ExceptionReport><Exception><ExceptionText>Key missing</ExceptionText></Exception></ExceptionReport>');
  await expect(listService('https://town.example/wfs')).rejects.toThrow('Key missing');
});

it('filters by every word, without case and accents', () => {
  const row = (title: string): ServiceRow => ({ title, name: 'x', group: null, kind: 'WMS', action: { notDrawable: '' } });
  const rows = [row('Départements de France'), row('Communes de France')];
  expect(filteredRows(rows, 'france departement').map(({ title }) => title)).toEqual(['Départements de France']);
});
