import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { RequestErrorEvent, type ImageryProvider, type Resource } from 'cesium';
import { useAuthStore } from '../../src/features/auth/store';
import { importUrlIntoViewer } from '../../src/features/dataSources/importIntoViewer';
import { useOgcLayersCesium } from '../../src/hooks/useOgcLayersCesium';
import { useOgcLayersMapLibre } from '../../src/hooks/useOgcLayersMapLibre';
import {
  fetchWithPlatformToken,
  platformTileRequest,
  takesPlatformToken,
} from '../../src/lib/platformToken';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { useAppStore } from '../../src/store/app';
import {
  loadWfsLayer,
  rasterTileTemplate,
  useOgcLayerStore,
  wfsFeatureUrl,
  type OGCLayer,
} from '../../src/store/ogcLayers';

const ORIGIN = window.location.origin;
const HOST = window.location.host;

const THIRD_PARTY_URLS = [
  'https://ows.example/ogc/wms',
  '//ows.example/ogc/wms',
  '/\\ows.example/ogc/wms',
  `https://ows.example/ogc/wms?next=${ORIGIN}/ogc/wms`,
  `https://ows.example/${ORIGIN}/ogc/wms`,
  `${ORIGIN}.ows.example/ogc/wms`,
  `${ORIGIN}@ows.example/ogc/wms`,
  `https://${HOST}@ows.example/ogc/wms`,
  `https://ows.example\\@${HOST}/ogc/wms`,
  'https://ows.example/api/v1/branches/b-1/tiles/1/2/3',
  `${ORIGIN}.ows.example/api/v1/branches/b-1/tiles/1/2/3`,
  `${ORIGIN}@ows.example/api/v1/branches/b-1/tiles/1/2/3`,
  'http:/ogc/wms',
  'http://ogc/wms',
];

const OTHER_PLATFORM_URLS = [
  '/api/v1/datasets',
  '/api/v1/branches/b-1',
  '/api/v1/branches/b-1/features',
  '/api/v1/branches/b-1/tilesx/1/2/3',
  '/api/v1/branches/b-1/export/tiles/1/2/3',
  '/api/v1/branches/b-1/tiles/../export/geojson',
  '/api/v1/branches/../tiles/1/2/3',
  '/api/v1/branches/b-1/tiles/%2e%2e/export/geojson',
  '/api/v1/branches/b-1/tiles/..%2Fexport/geojson',
  '/x/api/v1/branches/b-1/tiles/1/2/3',
  '/ogcx/wms',
  '/x/ogc/wms',
  '/ogc/../jupyter/lab',
  '/ogc/%2e%2e/jupyter/lab',
  '/ogc/..%2Fjupyter/lab',
  '/ogc/x\\..\\..\\jupyter/lab',
];

const JWT = 'jwt-first';
const NEXT_JWT = 'jwt-second';

function signIn(token: string): void {
  useAuthStore.setState({ loggedIn: true, user: { email: 'owner@example.com' }, token });
}

function sessionToken(): string {
  const encode = (part: object) =>
    btoa(JSON.stringify(part)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
  return `${encode({ alg: 'HS256' })}.${encode({ sub: 'owner', role: 'viewer', exp: 4_102_444_800 })}.sig`;
}

const layerAt = (type: OGCLayer['type'], url: string): OGCLayer => ({
  id: type,
  name: 'sites',
  type,
  url,
});

const PLATFORM_LAYERS = [
  layerAt('wms', '/ogc/wms'),
  layerAt('wmts', `${ORIGIN}/ogc/wmts/sites/{TileMatrixSet}/{TileMatrix}/{TileRow}/{TileCol}.png`),
];

const FEATURES = {
  type: 'FeatureCollection',
  features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: {} }],
};

function stubFetch(status = 200) {
  const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) =>
    new Response(JSON.stringify(FEATURES), { status }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const sentAuthorization = (init?: RequestInit) => new Headers(init?.headers).get('Authorization');

function mountCesium() {
  const drawn: ImageryProvider[] = [];
  const viewer = {
    isDestroyed: () => false,
    imageryLayers: {
      addImageryProvider: (provider: ImageryProvider) => {
        drawn.push(provider);
        return provider;
      },
      contains: (provider: ImageryProvider) => drawn.includes(provider),
      remove: (provider: ImageryProvider) => drawn.splice(drawn.indexOf(provider), 1),
    },
  };
  const ref = { current: viewer } as unknown as Parameters<typeof useOgcLayersCesium>[0];
  renderHook(() => useOgcLayersCesium(ref));
  return drawn;
}

/** The tile resource a Cesium provider requests. WMS keeps it on an inner tile provider. */
function tileResource(provider: ImageryProvider): Resource {
  const { _resource, _tileProvider } = provider as unknown as {
    _resource: Resource;
    _tileProvider?: { _resource: Resource };
  };
  return _tileProvider?._resource ?? _resource;
}

beforeEach(() => {
  useAuthStore.setState({ loggedIn: false, user: null, token: null, error: null });
  useAgentLayerStore.setState({ layers: [], markers: [] });
  useOgcLayerStore.setState({ layers: [] });
  useAppStore.setState({ renderer: 'cesium', activeTab: 'globe' });
});

afterEach(() => vi.unstubAllGlobals());

describe('which urls take the platform token', () => {
  it.each(['/ogc/wms', `${ORIGIN}/ogc/ogc/collections/sites/items?limit=5`, '/martin/ts-1/3/4/5', '/api/v1/branches/b-1/tiles/3/4/5'])(
    '%s does',
    (url) => expect(takesPlatformToken(url)).toBe(true),
  );

  it.each([...THIRD_PARTY_URLS, ...OTHER_PLATFORM_URLS])('%s does not', (url) =>
    expect(takesPlatformToken(url)).toBe(false),
  );
});

describe('a MapLibre tile request', () => {
  it.each(THIRD_PARTY_URLS)('goes to %s unchanged and without the token', (url) => {
    signIn(JWT);
    expect(platformTileRequest(url)).toEqual({ url });
  });

  it('goes to the platform with the token of the moment and never in the url', () => {
    for (const layer of PLATFORM_LAYERS) {
      const url = rasterTileTemplate(layer);
      for (const token of [JWT, NEXT_JWT]) {
        signIn(token);
        expect(platformTileRequest(url)).toEqual({
          url,
          headers: { Authorization: `Bearer ${token}` },
        });
      }
      expect(url).toContain(`${ORIGIN}/ogc/`);
    }
  });

  it('goes to the platform without a header for a signed-out user', () => {
    expect(platformTileRequest('/ogc/wms')).toEqual({ url: `${ORIGIN}/ogc/wms`, headers: {} });
  });

  it('carries the token to the tiles of a branch layer', () => {
    signIn(JWT);
    useOgcLayerStore.getState().addBranchLayer('Parcels', 'b-1', { datasetIds: ['d-1'], attribution: undefined });
    const { addSource } = mountMapLibre();
    const [template] = addSource.mock.calls[0][1].tiles;
    const url = template.replace('{z}', '3').replace('{x}', '4').replace('{y}', '5');
    expect(platformTileRequest(url)).toEqual({
      url: `${ORIGIN}/api/v1/branches/b-1/tiles/3/4/5`,
      headers: { Authorization: `Bearer ${JWT}` },
    });
  });

  function mountMapLibre() {
    const listeners = new Map<string, (event: unknown) => void>();
    const addSource = vi.fn();
    const map = {
      isStyleLoaded: vi.fn(() => true),
      on: (type: string, listener: (event: unknown) => void) => listeners.set(type, listener),
      off: () => undefined,
      getStyle: (): { layers: never[]; sources: object } => ({ layers: [], sources: {} }),
      removeSource: () => undefined,
      addSource,
      addLayer: () => undefined,
    };
    const ref = { current: map } as unknown as Parameters<typeof useOgcLayersMapLibre>[0];
    renderHook(() => useOgcLayersMapLibre(ref));
    const refuse = (url: string) =>
      act(() => listeners.get('error')?.({ sourceId: 'ogc-layer-wms', error: { status: 401, url } }));
    const settle = () => act(() => listeners.get('idle')?.({}));
    return { map, addSource, refuse, settle };
  }

  it('is made again after a sign in', () => {
    useOgcLayerStore.setState({ layers: [PLATFORM_LAYERS[0]] });
    const { addSource } = mountMapLibre();
    expect(addSource).toHaveBeenCalledTimes(1);
    act(() => signIn(JWT));
    expect(addSource).toHaveBeenCalledTimes(2);
  });

  it('is made again after a sign in while tiles are still loading', () => {
    useOgcLayerStore.setState({ layers: [PLATFORM_LAYERS[0]] });
    const { map, addSource, settle } = mountMapLibre();
    map.getStyle = () => ({ layers: [], sources: { 'ogc-layer-wms': {} } });
    map.isStyleLoaded.mockReturnValue(false);
    act(() => signIn(JWT));
    expect(addSource).toHaveBeenCalledTimes(1);

    map.isStyleLoaded.mockReturnValue(true);
    settle();
    expect(addSource).toHaveBeenCalledTimes(2);
    settle();
    expect(addSource).toHaveBeenCalledTimes(2);
  });

  it('ends the session when the platform refuses the token, not when a third party does', () => {
    useOgcLayerStore.setState({ layers: [PLATFORM_LAYERS[0]] });
    const token = sessionToken();
    signIn(token);
    const { refuse } = mountMapLibre();

    refuse('https://ows.example/ogc/wms');
    expect(useAuthStore.getState().token).toBe(token);
    refuse(`${ORIGIN}/ogc/wms`);
    expect(useAuthStore.getState().token).toBeNull();
  });
});

describe('a Cesium imagery layer', () => {
  it('requests platform tiles with the current token, after a new sign in too', () => {
    signIn(JWT);
    useOgcLayerStore.setState({ layers: PLATFORM_LAYERS });
    const drawn = mountCesium();

    for (const token of [JWT, NEXT_JWT]) {
      act(() => signIn(token));
      expect(drawn).toHaveLength(PLATFORM_LAYERS.length);
      for (const provider of drawn) {
        const resource = tileResource(provider);
        expect(resource.headers).toEqual({ Authorization: `Bearer ${token}` });
        expect(resource.url.startsWith(`${ORIGIN}/ogc/`)).toBe(true);
        expect(resource.url).not.toContain(token);
      }
    }
  });

  it('requests third-party tiles without the token', () => {
    signIn(JWT);
    const parsable = THIRD_PARTY_URLS.filter((url) => URL.canParse(url, ORIGIN));
    useOgcLayerStore.setState({
      layers: parsable.flatMap((url) => [layerAt('wms', url), layerAt('xyz', url)]),
    });
    const drawn = mountCesium();

    expect(drawn).toHaveLength(2 * parsable.length);
    for (const provider of drawn) expect(tileResource(provider).headers).toEqual({});
  });

  it('ends the session when the platform refuses the token', () => {
    signIn(sessionToken());
    useOgcLayerStore.setState({ layers: [PLATFORM_LAYERS[0]] });
    const [provider] = mountCesium();

    act(() => provider.errorEvent.raiseEvent({ error: new RequestErrorEvent(401) }));
    expect(useAuthStore.getState().token).toBeNull();
  });
});

describe('features fetched from an OGC service', () => {
  it('come from the platform with the current token, and a redirect is refused', async () => {
    const fetchMock = stubFetch();
    const items = `${ORIGIN}/ogc/ogc/collections/sites/items`;
    useOgcLayerStore.setState({ layers: [layerAt('wfs', '/ogc/wfs')] });
    for (const token of [JWT, NEXT_JWT]) {
      fetchMock.mockClear();
      signIn(token);
      await loadWfsLayer(layerAt('wfs', '/ogc/wfs'));
      await importUrlIntoViewer(items, 'sites.geojson');
      const sent = fetchMock.mock.calls.filter(([url]) => url.startsWith(`${ORIGIN}/ogc/`));
      expect(sent.map(([url]) => url)).toEqual([wfsFeatureUrl(layerAt('wfs', '/ogc/wfs')), items]);
      for (const [, init] of sent) {
        expect(sentAuthorization(init)).toBe(`Bearer ${token}`);
        expect(init?.redirect).toBe('error');
      }
    }
  });

  it.each(THIRD_PARTY_URLS)('come from %s without the token', async (url) => {
    signIn(JWT);
    const fetchMock = stubFetch();
    await fetchWithPlatformToken(url);
    expect(fetchMock.mock.calls).toEqual([[url]]);
  });

  it('end the session on a platform 401 and leave it on a third-party one', async () => {
    stubFetch(401);
    const token = sessionToken();
    signIn(token);
    await expect(loadWfsLayer(layerAt('wfs', 'https://ows.example/wfs'))).rejects.toThrow('401');
    expect(useAuthStore.getState().token).toBe(token);
    await expect(loadWfsLayer(layerAt('wfs', '/ogc/wfs'))).rejects.toThrow('401');
    expect(useAuthStore.getState().token).toBeNull();
  });
});
