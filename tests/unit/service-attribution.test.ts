import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { viewerAttributions } from '../../src/features/attribution/attributions';
import { addOgcService, type AddableServiceType } from '../../src/features/dataSources/ogcService';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { useAppStore } from '../../src/store/app';
import { useOgcLayerStore } from '../../src/store/ogcLayers';
import { ATTRIBUTION, DATASET, fakePtolemy, MAIN_BRANCH } from './stubs/fakePtolemy';

const CAPABILITIES = `<?xml version="1.0"?>
<WMS_Capabilities version="1.3.0" xmlns="http://www.opengis.net/wms">
  <Capability><Layer>
    <Attribution><Title>Province of
      Ontario</Title></Attribution>
    <Layer><Name>roads</Name></Layer>
    <Layer><Name>zoning</Name><Attribution><Title>City of Toronto</Title></Attribution></Layer>
  </Layer></Capability>
</WMS_Capabilities>`;
const FEATURES = {
  type: 'FeatureCollection',
  features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: {} }],
};
const MARTIN_TEMPLATE = 'https://tiles.example/parcels/{z}/{x}/{y}';

const asked: string[] = [];

async function answer(input: RequestInfo | URL): Promise<Response> {
  const url = String(input);
  asked.push(url);
  if (url.startsWith('https://maps.example/wms')) return new Response(CAPABILITIES);
  if (url === 'https://tiles.example/parcels') {
    return Response.json({ attribution: '<a href="https://osm.example">© OSM</a> <b>contributors</b>' });
  }
  if (url.includes('/ogc/wfs')) return Response.json(FEATURES);
  if (url.startsWith('/api/v1/')) return fakePtolemy(url);
  return new Response('missing', { status: 404 });
}

function add(type: AddableServiceType, url: string, name = 'Layer') {
  return addOgcService(name, url, type);
}

beforeEach(() => {
  asked.length = 0;
  vi.stubGlobal('fetch', vi.fn(answer));
  useAppStore.setState({ renderer: 'maplibre', activeTab: 'globe' });
  useAgentLayerStore.setState({ layers: [] });
  useOgcLayerStore.setState({ layers: [] });
});

afterEach(() => vi.unstubAllGlobals());

describe('the credit of a service added by hand', () => {
  const origin = window.location.origin;
  it.each<{ type: AddableServiceType; url: string; name?: string }>([
    { type: 'wms', url: '/ogc/wms', name: DATASET.id },
    { type: 'wms', url: `${origin}/ogc/wms?LAYERS=${DATASET.id}` },
    { type: 'wfs', url: `/ogc/wfs?typeNames=fenestra:dataset-${DATASET.id}` },
    { type: 'wfs', url: `/ogc/wfs?typeNames=${DATASET.id}` },
    { type: 'xyz', url: `/ogc/ogc/collections/${DATASET.id}/tiles/WebMercatorQuad/{z}/{y}/{x}` },
    { type: 'wmts', url: `/ogc/wmts/${DATASET.id}/WebMercatorQuad/{TileMatrix}/{TileRow}/{TileCol}` },
    { type: 'xyz', url: `/api/v1/branches/${MAIN_BRANCH.id}/tiles/{z}/{x}/{y}` },
  ])('is the ptolemy dataset attribution for $type $url', async ({ type, url, name }) => {
    await add(type, url, name);
    expect(viewerAttributions()).toEqual([ATTRIBUTION]);
  });

  it.each([
    { layers: 'zoning', expected: ['City of Toronto'] },
    { layers: 'roads', expected: ['Province of Ontario'] },
    { layers: 'roads,zoning', expected: ['Province of Ontario', 'City of Toronto'] },
  ])('is what WMS capabilities state for $layers', async ({ layers, expected }) => {
    await add('wms', `https://maps.example/wms?map=city&layers=${layers}`);
    expect(viewerAttributions()).toEqual(expected);
    expect(asked[0]).toContain('map=city');
    expect(asked[0]).toContain('request=GetCapabilities');
  });

  it('is the text of the TileJSON attribution, without its html', async () => {
    await add('xyz', MARTIN_TEMPLATE);
    expect(viewerAttributions()).toEqual(['© OSM contributors']);
  });

  it('is not looked for on a server whose tiles are not at a TileJSON address', async () => {
    expect(await add('xyz', 'https://tiles.example/{z}/{x}/{y}.png')).toBe('Added Layer');
    expect(asked).toEqual([]);
  });

  it('is reported missing when the service cannot be asked, and the layer is still added', async () => {
    const status = await add('wms', 'https://absent.example/wms');
    expect(status).toBe('Added Layer. Its credit line could not be read: GetCapabilities answered HTTP 404');
    expect(useOgcLayerStore.getState().layers).toHaveLength(1);
  });
});
