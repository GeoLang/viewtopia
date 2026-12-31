import { notifications } from '@mantine/notifications';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Symbology } from '../../src/features/symbology/symbology';
import {
  captureStateForNewDocument,
  shareLayer,
  startDocumentBridge,
} from '../../src/live/documentBridge';
import { useLiveStore } from '../../src/live/liveStore';
import {
  emptyLiveDocument,
  type LiveLayerEntry,
  type LiveLayerSource,
} from '../../src/live/types';
import { layerStyle, useAgentLayerStore, type AgentLayer } from '../../src/store/agentLayers';
import { useAnnotationStore, type Annotation } from '../../src/store/annotations';
import { useAppStore, type Bookmark, type LayerItem } from '../../src/store/app';
import { useOgcLayerStore } from '../../src/store/ogcLayers';
import { layerOrder, stackLayers, useLayerOrderStore } from '../../src/store/layerOrder';
import { setLayerVisible } from '../../src/store/layerControls';
import { FakeAgoraServer } from './stubs/fakeAgoraServer';

const ANNOTATION_STORAGE_KEY = 'viewtopia-annotations';
const APP_STORAGE_KEY = 'viewtopia-app';

function storedBookmarkIds(): string[] {
  const stored = JSON.parse(localStorage.getItem(APP_STORAGE_KEY) ?? '{}');
  const bookmarks: Bookmark[] = stored.state?.bookmarks ?? [];
  return bookmarks.map((entry) => entry.id);
}

function appLayer(id: string, overrides: Partial<LayerItem> = {}): LayerItem {
  return { id, name: id.toUpperCase(), type: 'vector', visible: true, opacity: 1, ...overrides };
}

function agentLayer(id: string): AgentLayer {
  return {
    id,
    name: id,
    color: '#ff0000',
    geojson: {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: { x: 1 } },
      ],
    },
  };
}

function featureCollection(count: number): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: Array.from({ length: count }, (_, index) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [index / 10, 2] },
      properties: { x: index },
    })),
  };
}

function sourceEntry(
  id: string,
  source: LiveLayerSource,
  overrides: Partial<LiveLayerEntry> = {},
): LiveLayerEntry {
  return {
    layerId: id,
    name: id,
    type: 'geojson',
    visible: true,
    opacity: 1,
    order: 'V',
    source,
    ...overrides,
  };
}

function annotation(id: string, overrides: Partial<Annotation> = {}): Annotation {
  return { id, label: id, color: '#fff', lat: 1, lng: 2, createdAt: 1, ...overrides };
}

function bookmark(id: string): Bookmark {
  return { id, name: id, lat: 1, lng: 2, zoom: 5, createdAt: 1 };
}

/** Every entry written to one layer key since a mark, whichever frame carried it. */
function layerEntriesSent(id: string, since: number): LiveLayerEntry[] {
  return server.connection.editsSent
    .slice(since)
    .flatMap((message) =>
      message.type === 'op' ? [{ key: message.key, value: message.value }] : message.ops,
    )
    .filter((operation) => operation.key === `layers/${id}`)
    .map((operation) => operation.value as LiveLayerEntry);
}

function documentLayers(): Record<string, LiveLayerEntry> {
  return useLiveStore.getState().document.layers;
}

function orderedLayerIds(): string[] {
  return Object.values(documentLayers())
    .sort((left, right) => (left.order < right.order ? -1 : 1))
    .map((entry) => entry.layerId);
}

let server: FakeAgoraServer;
let stopBridge: () => void;

function goLive(): void {
  useLiveStore.getState().connect({ documentId: 'doc-1', token: 'jwt-token', role: 'edit' });
  server.accept();
}

describe('live document bridge', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    useAppStore.setState({ layers: [], bookmarks: [] });
    useLayerOrderStore.setState({ ids: [] });
    useOgcLayerStore.setState({ layers: [] });
    useAnnotationStore.setState({ annotations: [] });
    useAgentLayerStore.setState({ layers: [], rasterLayers: [] });
    server = new FakeAgoraServer();
    server.document = emptyLiveDocument('shared map');
    server.install();
    stopBridge = startDocumentBridge();
  });

  afterEach(() => {
    useLiveStore.getState().disconnect();
    stopBridge();
    server.restore();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('sends nothing while no document is live', () => {
    useAppStore.getState().addLayer(appLayer('roads'));
    useAnnotationStore.getState().addAnnotation(annotation('note'));
    expect(server.connections).toHaveLength(0);
  });

  it('writes a locally added layer to the document with a fractional order', () => {
    goLive();
    useAppStore.getState().addLayer(appLayer('roads'));
    const entry = server.document.layers.roads;
    expect(entry).toMatchObject({ layerId: 'roads', name: 'ROADS', visible: true, opacity: 1 });
    expect(entry.order.length).toBeGreaterThan(0);
  });

  it('never sends a layer that stays in the browser', () => {
    goLive();
    const { addLayer, setLayerColor } = useAgentLayerStore.getState();
    addLayer({ ...agentLayer('driven'), staysInBrowser: true });
    addLayer(agentLayer('shared'));
    setLayerColor('driven', '#00ff00');
    setLayerVisible('driven', false);

    expect(Object.keys(documentLayers())).toEqual(['shared']);
    expect(layerEntriesSent('driven', 0)).toEqual([]);
  });

  it('keeps locally added layers in list order', () => {
    goLive();
    for (const id of ['a', 'b', 'c']) useAppStore.getState().addLayer(appLayer(id));
    expect(orderedLayerIds()).toEqual(['a', 'b', 'c']);
  });

  it('sends one order change when a layer moves', () => {
    goLive();
    for (const id of ['a', 'b', 'c']) useAppStore.getState().addLayer(appLayer(id));
    const before = server.connection.operationsSent.length;
    stackLayers(['c', 'a', 'b']);
    const sent = server.connection.operationsSent.slice(before);
    expect(sent).toHaveLength(1);
    expect(sent[0].key).toBe('layers/c');
    expect(orderedLayerIds()).toEqual(['c', 'a', 'b']);
  });

  it('keeps one order of services and features for everyone', () => {
    goLive();
    useAgentLayerStore.getState().addLayer(agentLayer('roads'));
    const { id: photo } = useOgcLayerStore.getState().addLayer('photo', 'https://maps.example/{z}/{x}/{y}', 'xyz');
    expect(orderedLayerIds()).toEqual([photo, 'roads']);

    stackLayers(['roads', photo]);
    expect(orderedLayerIds()).toEqual(['roads', photo]);

    useAgentLayerStore.getState().addLayer(agentLayer('kept'));
    server.applyFromPeer('peer', 'layers/kept', { ...documentLayers().kept, order: '1' });
    expect(layerOrder()).toEqual(['kept', 'roads', photo]);
  });

  it('sends one batch when a single store change touches several layers', () => {
    goLive();
    useAppStore.setState({ layers: ['a', 'b', 'c'].map((id) => appLayer(id)) });

    expect(server.connection.operationsSent).toHaveLength(0);
    expect(server.connection.batchesSent).toHaveLength(1);
    expect(server.connection.batchesSent[0].ops.map((operation) => operation.key)).toEqual([
      'layers/a',
      'layers/b',
      'layers/c',
    ]);
    expect(orderedLayerIds()).toEqual(['a', 'b', 'c']);

    const before = server.connection.batchesSent.length;
    stackLayers(['c', 'b', 'a']);
    const sent = server.connection.batchesSent.slice(before);
    expect(sent).toHaveLength(1);
    expect(sent[0].ops.map((operation) => operation.key)).toEqual(['layers/b', 'layers/a']);
    expect(orderedLayerIds()).toEqual(['c', 'b', 'a']);
  });

  it('writes visibility and opacity changes to the document', () => {
    goLive();
    useAppStore.getState().addLayer(appLayer('roads'));
    useAppStore.getState().setLayerVisible('roads', false);
    useAppStore.getState().setLayerOpacity('roads', 0.35);
    expect(server.document.layers.roads).toMatchObject({ visible: false, opacity: 0.35 });
  });

  it('deletes the layer key when a layer is removed locally', () => {
    goLive();
    useAppStore.getState().addLayer(appLayer('roads'));
    useAppStore.getState().removeLayer('roads');
    expect(server.document.layers.roads).toBeUndefined();
    expect(server.connection.operationsSent.at(-1)).toMatchObject({
      key: 'layers/roads',
      value: null,
    });
  });

  it('applies peer layer edits into the layer list in document order', () => {
    goLive();
    server.applyFromPeer('ada', 'layers/second', {
      layerId: 'second',
      name: 'Second',
      type: 'raster',
      visible: true,
      opacity: 0.5,
      order: 'W',
    });
    server.applyFromPeer('ada', 'layers/first', {
      layerId: 'first',
      name: 'First',
      type: 'vector',
      visible: false,
      opacity: 1,
      order: 'V',
    });
    expect(useAppStore.getState().layers).toEqual([
      { id: 'first', name: 'First', type: 'vector', visible: false, opacity: 1 },
      { id: 'second', name: 'Second', type: 'raster', visible: true, opacity: 0.5 },
    ]);
  });

  it('removes a layer the peer deleted', () => {
    goLive();
    server.applyFromPeer('ada', 'layers/roads', {
      layerId: 'roads',
      name: 'Roads',
      type: 'vector',
      visible: true,
      opacity: 1,
      order: 'V',
    });
    expect(useAppStore.getState().layers).toHaveLength(1);
    server.applyFromPeer('ada', 'layers/roads', null);
    expect(useAppStore.getState().layers).toEqual([]);
  });

  it('carries agent layer style overrides on the referenced layer entry', () => {
    goLive();
    useAppStore.getState().addLayer(appLayer('plugin-layer'));
    useAgentLayerStore.getState().addLayer(agentLayer('plugin-layer'), false);
    useAgentLayerStore.getState().setLayerOpacity('plugin-layer', 0.8);
    expect(server.document.layers['plugin-layer'].styleOverrides).toEqual({
      color: '#ff0000',
      style: { opacity: 0.8 },
    });
  });

  it('carries the colour of a published agent layer on its entry', () => {
    goLive();
    useAgentLayerStore.getState().addLayer(agentLayer('parks'), false);
    expect(server.document.layers.parks.styleOverrides).toEqual({ color: '#ff0000' });
  });

  it('draws a peer layer in the colour the publisher gave it', () => {
    goLive();
    server.applyFromPeer(
      'ada',
      'layers/rivers',
      sourceEntry(
        'rivers',
        { kind: 'geojson', geojson: featureCollection(1) },
        { styleOverrides: { color: '#00ff00' } },
      ),
    );
    expect(useAgentLayerStore.getState().layers[0].color).toBe('#00ff00');
  });

  it('recolours an existing layer when a peer changes its colour, without echoing back', () => {
    goLive();
    useAgentLayerStore.getState().addLayer(agentLayer('parks'), false);
    const sent = server.connection.editsSent.length;
    const entry = server.document.layers.parks;
    server.applyFromPeer('ada', 'layers/parks', {
      ...entry,
      styleOverrides: { ...entry.styleOverrides, color: '#123456' },
    });

    expect(useAgentLayerStore.getState().layers[0].color).toBe('#123456');
    expect(server.connection.editsSent).toHaveLength(sent);
  });

  it('resizes the symbols of a layer when a peer changes their size, without echoing back', () => {
    goLive();
    useAgentLayerStore.getState().addLayer(agentLayer('parks'), false);
    useAgentLayerStore.getState().setLayerSize('parks', { radius: 9, lineWidth: 4 });
    const sent = server.connection.editsSent.length;
    const entry = server.document.layers.parks;
    expect(entry.styleOverrides?.style).toEqual({ radius: 9, lineWidth: 4 });
    server.applyFromPeer('ada', 'layers/parks', {
      ...entry,
      styleOverrides: { ...entry.styleOverrides, style: { radius: 12 } },
    });

    expect(layerStyle(useAgentLayerStore.getState().layers[0])).toMatchObject({ radius: 12, lineWidth: 2 });
    expect(server.connection.editsSent).toHaveLength(sent);
  });

  it('moves the lines of a layer to a depth when a peer picks a column, and back', () => {
    goLive();
    useAgentLayerStore.getState().addLayer(agentLayer('pipes'), false);
    const entry = server.document.layers.pipes;
    const lineHeights = { from: 'depth', field: 'depth' } as const;
    server.applyFromPeer('ada', 'layers/pipes', { ...entry, styleOverrides: { style: { lineHeights } } });
    expect(useAgentLayerStore.getState().layers[0].style?.lineHeights).toEqual(lineHeights);

    server.applyFromPeer('ada', 'layers/pipes', { ...entry, styleOverrides: { style: {} } });
    expect(useAgentLayerStore.getState().layers[0].style?.lineHeights).toBeUndefined();
  });

  it('sends no colour for a peer layer the publisher left uncoloured', () => {
    goLive();
    server.applyFromPeer(
      'ada',
      'layers/rivers',
      sourceEntry('rivers', { kind: 'geojson', geojson: featureCollection(2) }),
    );

    const before = server.connection.editsSent.length;
    setLayerVisible('rivers', false);

    const sent = layerEntriesSent('rivers', before);
    expect(sent).not.toHaveLength(0);
    for (const entry of sent) expect(entry.styleOverrides?.color).toBeUndefined();
    expect(server.document.layers.rivers.styleOverrides?.color).toBeUndefined();
  });

  it('keeps the publisher colour on a peer layer a local edit touches', () => {
    goLive();
    server.applyFromPeer(
      'ada',
      'layers/rivers',
      sourceEntry(
        'rivers',
        { kind: 'geojson', geojson: featureCollection(2) },
        { styleOverrides: { color: '#00ff00' } },
      ),
    );

    setLayerVisible('rivers', false);

    expect(useAgentLayerStore.getState().layers[0].color).toBe('#00ff00');
    expect(server.document.layers.rivers.styleOverrides).toEqual({ color: '#00ff00' });
  });

  it('applies a peer style override to the agent layer', () => {
    goLive();
    useAgentLayerStore.getState().addLayer(agentLayer('plugin-layer'), false);
    server.applyFromPeer('ada', 'layers/plugin-layer', {
      layerId: 'plugin-layer',
      name: 'Plugin',
      type: 'vector',
      visible: true,
      opacity: 1,
      order: 'V',
      styleOverrides: {
        style: { opacity: 0.2 },
        symbology: {
          kind: 'rules',
          rules: [{ field: 'x', op: '==', value: '1', color: '#00ff00' }],
        },
      },
    });
    const layer = useAgentLayerStore.getState().layers[0];
    expect(layer.style?.opacity).toBe(0.2);
    expect(layer.symbology?.kind).toBe('rules');
  });

  it('gives a peer the marker columns of a shared layer', () => {
    goLive();
    server.applyFromPeer('ada', 'layers/scores', {
      layerId: 'scores',
      name: 'Site scores',
      type: 'geojson',
      visible: true,
      opacity: 1,
      order: 'V',
      styleOverrides: { style: { markerNumberField: 'rank', markerTitleField: 'name' } },
      source: { kind: 'geojson', geojson: agentLayer('scores').geojson },
    });

    expect(useAgentLayerStore.getState().layers[0].style).toEqual({
      markerNumberField: 'rank',
      markerTitleField: 'name',
    });
  });

  it('publishes a layer zoom range and takes a peer range back', () => {
    goLive();
    useAgentLayerStore.getState().addLayer(agentLayer('rivers'), false);
    useAgentLayerStore.getState().setZoomRange('rivers', { min: 8, max: 12 });

    expect(documentLayers().rivers.styleOverrides?.zoomRange).toEqual({ min: 8, max: 12 });

    server.applyFromPeer('ada', 'layers/rivers', {
      ...documentLayers().rivers,
      styleOverrides: { zoomRange: { min: 3, max: 6 } },
    });
    expect(useAgentLayerStore.getState().layers[0].zoomRange).toEqual({ min: 3, max: 6 });

    server.applyFromPeer('ada', 'layers/rivers', {
      ...documentLayers().rivers,
      styleOverrides: {},
    });
    expect(useAgentLayerStore.getState().layers[0].zoomRange).toBeUndefined();
  });

  it('shares where the report of a layer is and takes a replaced key from a peer', () => {
    const resultUrl = '/tiles/v1/assets/basin/documents/doc.geojson?tile_key=';
    goLive();
    useAgentLayerStore.getState().addLayer({ ...agentLayer('basin'), resultUrl: `${resultUrl}old` }, false);
    expect(documentLayers().basin.styleOverrides?.resultUrl).toBe(`${resultUrl}old`);

    server.applyFromPeer('ada', 'layers/basin', {
      ...documentLayers().basin,
      styleOverrides: { resultUrl: `${resultUrl}new` },
    });
    expect(useAgentLayerStore.getState().layers[0].resultUrl).toBe(`${resultUrl}new`);
  });

  it('shares every feature with the filter, label and click columns beside them', () => {
    goLive();
    useAgentLayerStore
      .getState()
      .addLayer({ ...agentLayer('sites'), geojson: featureCollection(3) }, false);
    const display = {
      filter: [{ field: 'x', op: '>=' as const, value: '1' }],
      labelField: 'x',
      clickFields: ['x'],
    };
    useAgentLayerStore.getState().setFeatureDisplay('sites', display);

    expect(documentLayers().sites.styleOverrides).toMatchObject(display);
    expect(documentLayers().sites.source).toEqual({
      kind: 'geojson',
      geojson: featureCollection(3),
    });
  });

  it('draws a peer layer with the filter the peer set, and clears it when the peer does', () => {
    goLive();
    const source: LiveLayerSource = { kind: 'geojson', geojson: featureCollection(3) };
    const filter = [{ field: 'x', op: '==' as const, value: '2' }];
    server.applyFromPeer('ada', 'layers/sites', sourceEntry('sites', source, { styleOverrides: { filter } }));
    const drawn = () =>
      useAgentLayerStore.getState().layers[0].geojson.features.map((f) => f.properties?.x);
    expect(drawn()).toEqual([2]);

    server.applyFromPeer('ada', 'layers/sites', sourceEntry('sites', source));
    expect(drawn()).toEqual([0, 1, 2]);
    expect(useAgentLayerStore.getState().layers[0].filter).toBeUndefined();
  });

  it('writes annotations to the document and takes peer annotations back', () => {
    goLive();
    useAnnotationStore.getState().addAnnotation(annotation('note-1'));
    expect(server.document.annotations['note-1']).toMatchObject({ id: 'note-1', label: 'note-1' });

    server.applyFromPeer('ada', 'annotations/note-2', annotation('note-2', { createdAt: 2 }));
    expect(useAnnotationStore.getState().annotations.map((entry) => entry.id)).toEqual([
      'note-1',
      'note-2',
    ]);

    server.applyFromPeer('ada', 'annotations/note-1', null);
    expect(useAnnotationStore.getState().annotations.map((entry) => entry.id)).toEqual(['note-2']);
  });

  it('writes camera bookmarks to the document and takes peer bookmarks back', () => {
    goLive();
    useAppStore.getState().addBookmark(bookmark('home'));
    expect(server.document.bookmarks.home).toMatchObject({ id: 'home', zoom: 5 });

    server.applyFromPeer('ada', 'bookmarks/site', { ...bookmark('site'), createdAt: 2 });
    expect(useAppStore.getState().bookmarks.map((entry) => entry.id)).toEqual(['home', 'site']);
  });

  it('seeds a document created here with what is already on screen', () => {
    useAppStore.getState().addLayer(appLayer('roads'));
    useAnnotationStore.getState().addAnnotation(annotation('note-1'));
    useAppStore.getState().addBookmark(bookmark('home'));

    captureStateForNewDocument();
    goLive();

    expect(Object.keys(server.document.layers)).toEqual(['roads']);
    expect(Object.keys(server.document.annotations)).toEqual(['note-1']);
    expect(Object.keys(server.document.bookmarks)).toEqual(['home']);
    expect(useAppStore.getState().layers.map((layer) => layer.id)).toEqual(['roads']);
  });

  it('does not push local state into a document that already has content', () => {
    useAppStore.getState().addLayer(appLayer('roads'));
    server.document = {
      ...emptyLiveDocument('theirs'),
      layers: {
        theirs: {
          layerId: 'theirs',
          name: 'Theirs',
          type: 'vector',
          visible: true,
          opacity: 1,
          order: 'V',
        },
      },
    };
    captureStateForNewDocument();
    goLive();
    expect(Object.keys(server.document.layers)).toEqual(['theirs']);
    expect(useAppStore.getState().layers.map((layer) => layer.id)).toEqual(['theirs']);
  });

  it('publishes the features of a local agent layer', () => {
    goLive();
    useAgentLayerStore.getState().addLayer(agentLayer('parks'), false);

    const entry = server.document.layers.parks;
    expect(entry.source).toEqual({ kind: 'geojson', geojson: agentLayer('parks').geojson });
    expect(entry.order.length).toBeGreaterThan(0);
    expect(useAppStore.getState().layers.map((layer) => layer.id)).toEqual(['parks']);
  });

  it('deletes the entry when a published agent layer is removed locally', () => {
    goLive();
    useAgentLayerStore.getState().addLayer(agentLayer('parks'), false);
    useAgentLayerStore.getState().removeLayer('parks');
    expect(server.document.layers.parks).toBeUndefined();
  });

  it('draws a peer layer that carries its features, without echoing it back', () => {
    goLive();
    const sent = server.connection.editsSent.length;
    server.applyFromPeer(
      'ada',
      'layers/rivers',
      sourceEntry('rivers', { kind: 'geojson', geojson: featureCollection(2) }),
    );

    const layer = useAgentLayerStore.getState().layers[0];
    expect(layer.id).toBe('rivers');
    expect(layer.geojson.features).toHaveLength(2);
    expect(useAppStore.getState().layers.map((item) => item.id)).toEqual(['rivers']);
    expect(server.connection.editsSent).toHaveLength(sent);
  });

  it('hides a drawn layer the peer switched off, and shows it again', () => {
    goLive();
    const geojson = featureCollection(2);
    server.applyFromPeer('ada', 'layers/rivers', sourceEntry('rivers', { kind: 'geojson', geojson }));

    server.applyFromPeer(
      'ada',
      'layers/rivers',
      sourceEntry('rivers', { kind: 'geojson', geojson }, { visible: false }),
    );
    expect(useAgentLayerStore.getState().layers[0].visible).toBe(false);

    server.applyFromPeer('ada', 'layers/rivers', sourceEntry('rivers', { kind: 'geojson', geojson }));
    expect(useAgentLayerStore.getState().layers[0].visible).toBe(true);
  });

  it('sends a layer switched off locally without dropping its features', () => {
    goLive();
    server.applyFromPeer(
      'ada',
      'layers/rivers',
      sourceEntry('rivers', { kind: 'geojson', geojson: featureCollection(2) }),
    );

    setLayerVisible('rivers', false);

    expect(server.document.layers.rivers).toMatchObject({
      visible: false,
      source: { kind: 'geojson' },
    });
    expect(useAgentLayerStore.getState().layers[0].visible).toBe(false);
  });

  it('replaces the layer when the peer rewrites the same entry', () => {
    goLive();
    const geojson = featureCollection(1);
    server.applyFromPeer('ada', 'layers/rivers', sourceEntry('rivers', { kind: 'geojson', geojson }));
    server.applyFromPeer(
      'ada',
      'layers/rivers',
      sourceEntry('rivers', { kind: 'geojson', geojson: featureCollection(3) }),
    );

    const layers = useAgentLayerStore.getState().layers;
    expect(layers).toHaveLength(1);
    expect(layers[0].geojson.features).toHaveLength(3);
  });

  it('removes the layer when the peer deletes the entry', () => {
    goLive();
    server.applyFromPeer(
      'ada',
      'layers/rivers',
      sourceEntry('rivers', { kind: 'geojson', geojson: featureCollection(1) }),
    );
    expect(useAgentLayerStore.getState().layers).toHaveLength(1);

    server.applyFromPeer('ada', 'layers/rivers', null);
    expect(useAgentLayerStore.getState().layers).toEqual([]);
  });

  it('fetches a url source and applies the style overrides that came with it', async () => {
    const geojson = featureCollection(2);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: true, json: async () => geojson }),
    );
    goLive();
    server.applyFromPeer(
      'ada',
      'layers/hosted',
      sourceEntry(
        'hosted',
        { kind: 'url', url: 'https://share.example/hosted.geojson', format: 'geojson' },
        { styleOverrides: { style: { opacity: 0.4 } } },
      ),
    );
    await vi.advanceTimersByTimeAsync(0);

    expect(fetch).toHaveBeenCalledWith('https://share.example/hosted.geojson');
    const layer = useAgentLayerStore.getState().layers[0];
    expect(layer.id).toBe('hosted');
    expect(layer.geojson.features).toHaveLength(2);
    expect(layer.style?.opacity).toBe(0.4);
  });

  it('leaves the layer absent and warns once when the source url fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    goLive();
    server.applyFromPeer(
      'ada',
      'layers/hosted',
      sourceEntry('hosted', {
        kind: 'url',
        url: 'https://share.example/hosted.geojson',
        format: 'geojson',
      }),
    );
    await vi.advanceTimersByTimeAsync(0);

    expect(useAgentLayerStore.getState().layers).toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('restores the stored annotations when the session ends', () => {
    localStorage.setItem(ANNOTATION_STORAGE_KEY, JSON.stringify([annotation('mine')]));
    useAnnotationStore.setState({ annotations: [annotation('mine')] });
    goLive();
    server.applyFromPeer('ada', 'annotations/theirs', annotation('theirs'));
    expect(useAnnotationStore.getState().annotations.map((entry) => entry.id)).toContain('theirs');

    useLiveStore.getState().disconnect();
    expect(useAnnotationStore.getState().annotations.map((entry) => entry.id)).toEqual(['mine']);
    expect(JSON.parse(localStorage.getItem(ANNOTATION_STORAGE_KEY) ?? '[]')).toHaveLength(1);
  });

  it('restores the local bookmarks when the session ends', () => {
    useAppStore.setState({ bookmarks: [bookmark('mine')] });
    goLive();
    server.applyFromPeer('ada', 'bookmarks/theirs', bookmark('theirs'));
    expect(useAppStore.getState().bookmarks.map((entry) => entry.id)).toEqual(['theirs']);
    expect(storedBookmarkIds()).toEqual(['mine']);

    useLiveStore.getState().disconnect();
    expect(useAppStore.getState().bookmarks.map((entry) => entry.id)).toEqual(['mine']);
    expect(storedBookmarkIds()).toEqual(['mine']);
  });

  it('takes a layer back out of the local stores when its frame is undone', () => {
    goLive();
    useAppStore.getState().addLayer(appLayer('roads'));
    expect(server.document.layers.roads).toBeDefined();

    useLiveStore.getState().undo();
    expect(server.document.layers.roads).toBeUndefined();
    expect(useAppStore.getState().layers).toHaveLength(0);
  });

  it('keeps a layer agora refused on screen as unshared, and shares it on request', () => {
    vi.spyOn(notifications, 'show').mockImplementation(() => '');
    goLive();
    server.autoAck = false;
    useAgentLayerStore.getState().addLayer(agentLayer('parks'), false);
    server.connection.deliver({
      type: 'error',
      clientSeq: 1,
      reason: 'document state limit reached',
    });

    expect(documentLayers().parks).toBeUndefined();
    expect(useAgentLayerStore.getState().layers.map((layer) => layer.id)).toEqual(['parks']);
    expect([...useLiveStore.getState().unsharedLayerIds]).toEqual(['parks']);

    server.autoAck = true;
    shareLayer('parks');
    expect(server.document.layers.parks.source?.kind).toBe('geojson');
    expect(useLiveStore.getState().unsharedLayerIds.size).toBe(0);
  });

  it('takes a refused annotation off the map', () => {
    vi.spyOn(notifications, 'show').mockImplementation(() => '');
    goLive();
    server.autoAck = false;
    useAnnotationStore.getState().addAnnotation(annotation('note'));
    server.connection.deliver({ type: 'error', clientSeq: 1, reason: 'database error' });
    expect(useAnnotationStore.getState().annotations).toEqual([]);
  });

  it('keeps colours with too many classes to share on this screen, with one notice', () => {
    const shown = vi.spyOn(notifications, 'show').mockImplementation(() => '');
    goLive();
    useAgentLayerStore.getState().addLayer(agentLayer('addresses'), false);
    // 2000 categories of over 33 bytes each are more than 64 KiB
    const symbology: Symbology = {
      kind: 'categorized',
      field: 'address',
      categories: Array.from({ length: 2000 }, (_, index) => ({
        value: `${index} Main Street`,
        color: '#4e79a7',
      })),
    };
    useAgentLayerStore.getState().setSymbology('addresses', symbology);
    useAgentLayerStore.getState().setLayerOpacity('addresses', 0.5);
    server.applyFromPeer('ada', 'layers/addresses', {
      ...documentLayers().addresses,
      name: 'renamed',
    });

    expect(useLiveStore.getState().pending).toEqual({});
    expect(server.document.layers.addresses.styleOverrides).toEqual({
      color: '#ff0000',
      style: { opacity: 0.5 },
    });
    expect(useAgentLayerStore.getState().layers[0].symbology).toEqual(symbology);
    expect(shown).toHaveBeenCalledTimes(1);
  });

  it('keeps a bookmark added during a session out of local storage', () => {
    useAppStore.setState({ bookmarks: [bookmark('mine')] });
    goLive();
    useAppStore.getState().addBookmark(bookmark('shared'));
    expect(server.document.bookmarks.shared).toMatchObject({ id: 'shared' });
    expect(storedBookmarkIds()).toEqual(['mine']);
  });
});
