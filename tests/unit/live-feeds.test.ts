import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addLiveFeed } from '../../src/features/liveFeeds/addLiveFeed';
import { feedRecord, isLive, useFeedStore } from '../../src/features/liveFeeds/feedStore';
import type { LiveFeed } from '../../src/features/liveFeeds/liveFeed';
import { startLiveFeeds } from '../../src/features/liveFeeds/polling';
import { readHistory } from '../../src/features/liveFeeds/sensorThings';
import { applyProject, serializeProject } from '../../src/features/project/projectFile';
import { buildCategorized } from '../../src/features/symbology/symbology';
import { startDocumentBridge } from '../../src/live/documentBridge';
import { useLiveStore } from '../../src/live/liveStore';
import { emptyLiveDocument } from '../../src/live/types';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { useAppStore } from '../../src/store/app';
import { changeLayers, useLayerHistoryStore } from '../../src/store/layerHistory';
import { useLayerLoadErrorStore } from '../../src/store/layerLoadErrors';
import { vehicleFeed, type TestVehicle } from '../vehicleFeed';
import { FakeAgoraServer } from './stubs/fakeAgoraServer';

const START = Date.parse('2026-12-31T12:00:00Z');
const FEED: LiveFeed = { kind: 'gtfsRealtime', url: 'https://buses.example/positions.pb' };
const SENSORS_URL = 'https://sensors.example/v1.1';

const bus = (longitude: number, more: Partial<TestVehicle> = {}): TestVehicle => ({
  id: 'bus 7',
  route: '12',
  latitude: 45,
  longitude,
  ...more,
});

const nowSeconds = () => Math.floor(Date.now() / 1000);
let answer: (url: string) => Response;
let requested: string[];
let stop: () => void;

const drawnLayer = () => useAgentLayerStore.getState().layers[0];
const drawnLongitudes = () =>
  drawnLayer().geojson.features.map(({ geometry }) => (geometry as GeoJSON.Point).coordinates[0]);
const pass = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);

function showPage(visibility: DocumentVisibilityState) {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(visibility);
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeEach(() => {
  vi.useFakeTimers({ now: START, toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  useAgentLayerStore.setState({ layers: [], rasterLayers: [], markers: [] });
  useLayerHistoryStore.getState().clear();
  useLayerLoadErrorStore.setState({ errors: {} });
  useFeedStore.setState({}, true);
  requested = [];
  answer = () => new Response(vehicleFeed(nowSeconds(), [bus(requested.length)]));
  vi.stubGlobal('fetch', (url: string) => {
    requested.push(url);
    return Promise.resolve(answer(url));
  });
  stop = startLiveFeeds();
});

afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const addBuses = () => addLiveFeed({ name: 'Buses', kind: 'gtfsRealtime', url: FEED.url });

describe('vehicle positions', () => {
  it('has the route, speed and time of a vehicle, and leaves out one without a position', async () => {
    answer = () =>
      new Response(
        vehicleFeed(nowSeconds(), [
          bus(7, { metresPerSecond: 10, seconds: nowSeconds() - 30 }),
          bus(0, { id: 'parked', latitude: 0 }),
        ]),
      );
    await addBuses();
    expect(drawnLayer().geojson.features).toEqual([
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [7, 45] },
        properties: { route: '12', vehicle: 'bus 7', status: 'at the stop', speed_kmh: 36, time: '2026-12-31T11:59:30Z' },
      },
    ]);
  });

  it('refuses an answer that is no vehicle feed', async () => {
    answer = () => new Response('<html>');
    await expect(addBuses()).rejects.toThrow('GTFS-Realtime');
    expect(useAgentLayerStore.getState().layers).toEqual([]);
  });

  it('moves the vehicles every 15 seconds, and waits longer when the server says so', async () => {
    await addBuses();
    await pass(14);
    expect(requested).toHaveLength(1);
    await pass(1);
    expect(drawnLongitudes()).toEqual([2]);
    answer = () =>
      new Response(vehicleFeed(nowSeconds(), [bus(requested.length)]), { headers: { 'Cache-Control': 'public, max-age=60' } });
    await pass(15);
    expect(requested).toHaveLength(3);
    await pass(59);
    expect(requested).toHaveLength(3);
    await pass(1);
    expect(requested).toHaveLength(4);
  });

  it('is not read while the layer is hidden, the page is in the background, or after it is removed', async () => {
    await addBuses();
    const { id } = drawnLayer();
    useAgentLayerStore.getState().setLayerVisible(id, false);
    await pass(60);
    expect(requested).toHaveLength(1);
    useAgentLayerStore.getState().setLayerVisible(id, true);
    await pass(0);
    expect(requested).toHaveLength(2);

    showPage('hidden');
    await pass(60);
    expect(requested).toHaveLength(2);
    showPage('visible');
    await pass(0);
    expect(requested).toHaveLength(3);

    useAgentLayerStore.getState().removeLayer(id);
    await pass(60);
    expect(requested).toHaveLength(3);
  });

  it('does not read more often when the layer is hidden and shown again', async () => {
    await addBuses();
    const { id } = drawnLayer();
    for (let times = 0; times < 5; times++) {
      useAgentLayerStore.getState().setLayerVisible(id, false);
      useAgentLayerStore.getState().setLayerVisible(id, true);
      await pass(1);
    }
    expect(requested).toHaveLength(1);
  });

  it('is not live after a failed read, and takes the vehicles off after 5 minutes', async () => {
    await addBuses();
    expect(isLive(feedRecord(FEED)!)).toBe(true);
    answer = () => new Response('', { status: 503 });
    await pass(15);
    expect(isLive(feedRecord(FEED)!)).toBe(false);
    expect(useLayerLoadErrorStore.getState().errors[drawnLayer().id]).toContain('503');
    expect(drawnLongitudes()).toEqual([1]);
    await pass(5 * 60);
    expect(drawnLongitudes()).toEqual([]);
    expect(requested.length).toBeLessThan(8);

    answer = () => new Response(vehicleFeed(nowSeconds(), [bus(9)]));
    useLayerLoadErrorStore.getState().retry(drawnLayer().id);
    await pass(15);
    expect(isLive(feedRecord(FEED)!)).toBe(true);
    expect(drawnLongitudes()).toEqual([9]);
    expect(useLayerLoadErrorStore.getState().errors).toEqual({});
  });

  it('is not live when the server repeats an old feed', async () => {
    const seconds = nowSeconds();
    answer = () => new Response(vehicleFeed(seconds, [bus(3)]));
    await addBuses();
    await pass(6 * 60);
    expect(isLive(feedRecord(FEED)!)).toBe(false);
    expect(drawnLongitudes()).toEqual([]);
  });

  it('keeps the colours of the user on new positions, and undoes them after a read', async () => {
    answer = () =>
      new Response(vehicleFeed(nowSeconds(), [bus(requested.length), bus(50, { id: 'bus 8', route: '3' })]));
    await addBuses();
    const { id } = drawnLayer();
    const color = () => drawnLayer().geojson.features[0].properties?.['marker-color'];
    changeLayers(() => useAgentLayerStore.getState().setSymbology(id, buildCategorized(drawnLayer(), 'route')));
    await pass(15);
    expect(drawnLongitudes()).toEqual([2, 50]);
    expect(color()).toBeDefined();
    useLayerHistoryStore.getState().undo();
    expect(drawnLayer().symbology).toBeUndefined();
    expect(drawnLongitudes()).toEqual([2, 50]);
    expect(color()).toBeUndefined();
  });
});

describe('a saved or shared map', () => {
  it('has the address and no positions, and is read again when it opens', async () => {
    await addBuses();
    const saved = serializeProject('town');
    expect(saved.agentLayers[0]).toMatchObject({ name: 'Buses', liveFeed: FEED, geojson: { features: [] } });
    useAgentLayerStore.setState({ layers: [] });
    await pass(20);
    applyProject(JSON.parse(JSON.stringify(saved)));
    await pass(0);
    expect(drawnLongitudes()).toEqual([2]);
  });

  it('sends the address to a live map once, and no reading', async () => {
    useAppStore.setState({ layers: [] });
    const server = new FakeAgoraServer();
    server.document = emptyLiveDocument('town');
    server.install();
    const stopBridge = startDocumentBridge();
    useLiveStore.getState().connect({ documentId: 'doc-1', token: 'jwt', role: 'edit' });
    server.accept();
    await addBuses();
    await pass(1);
    const entry = () => useLiveStore.getState().document.layers[drawnLayer().id];
    const first = entry();
    expect(first).toMatchObject({ source: { geojson: { features: [] } }, styleOverrides: { liveFeed: FEED } });
    await pass(30);
    expect(drawnLongitudes()).toEqual([3]);
    expect(entry()).toBe(first);
    useLiveStore.getState().disconnect();
    stopBridge();
    server.restore();
  });
});

describe('sensors', () => {
  const datastream = (id: number, property: string, result: unknown, phenomenonTime: string) => ({
    '@iot.id': id,
    name: `${property} at the bridge`,
    unitOfMeasurement: { name: 'degree Celsius', symbol: '°C' },
    ObservedProperty: { name: property },
    Observations: [{ result, phenomenonTime }],
  });
  const thing = (id: number, longitude: number, datastreams: unknown[]) => ({
    '@iot.id': id,
    name: `Station ${id}`,
    // hamburg sends a feature here, most services a geometry
    Locations: [{ location: { type: 'Feature', geometry: { type: 'Point', coordinates: [longitude, 53] } } }],
    Datastreams: datastreams,
  });
  const things = [
    thing(1, 10, [
      datastream(5, 'Water temperature', 4.5, '2026-12-31T11:45:00Z/2026-12-31T11:59:59Z'),
      datastream(6, 'Air temperature', 1, '2026-12-01T11:45:00Z'),
      { ...datastream(8, 'Level', 2, '2026-12-31T11:00:00Z'), name: 'Level each hour' },
      { ...datastream(9, 'Level', 3, '2026-12-31T11:00:00Z'), name: 'Level each day' },
    ]),
    thing(2, 11, [datastream(7, 'Water temperature', 6, '2025-01-01T00:00:00Z')]),
  ];
  const isCount = (url: string) => url.includes('$top=1&');

  it('are read page by page, with grey for a sensor without a reading in 24 hours', async () => {
    answer = (url) => {
      if (url.includes('page=2')) return Response.json({ value: [things[1]] });
      const next = isCount(url) ? {} : { '@iot.nextLink': `${SENSORS_URL}/Things?page=2` };
      return Response.json({ '@iot.count': 2, value: [things[0]], ...next });
    };
    await addLiveFeed({ name: 'River', kind: 'sensorThings', url: `${SENSORS_URL}/` });
    expect(drawnLongitudes()).toEqual([10, 11]);
    expect(drawnLayer().geojson.features.map(({ properties }) => properties)).toEqual([
      {
        name: 'Station 1',
        'Water temperature (°C)': 4.5,
        'Level each hour (°C)': 2,
        'Level each day (°C)': 3,
        sensor: `${SENSORS_URL}/Things(1)`,
      },
      expect.objectContaining({ name: 'Station 2', sensor: `${SENSORS_URL}/Things(2)`, 'marker-color': '#9ca3af' }),
    ]);
    const reading = feedRecord(drawnLayer().liveFeed!)!.reading!;
    expect(reading.at(Date.now()).oldCount).toBe(1);
    const [water] = reading.sensorReadings!.get(`${SENSORS_URL}/Things(1)`)!;
    expect(water).toMatchObject({ value: 4.5, unit: '°C', time: Date.parse('2026-12-31T11:59:59Z') });

    answer = () =>
      Response.json({
        value: [
          { result: 5, phenomenonTime: '2026-12-31T11:00:00Z' },
          { result: 'broken', phenomenonTime: '2026-12-31T10:00:00Z' },
          { result: 3, phenomenonTime: '2026-12-31T09:00:00Z' },
        ],
      });
    const history = await readHistory(water);
    expect(requested.at(-1)).toContain(`${SENSORS_URL}/Datastreams(5)/Observations`);
    expect(history.map(({ value }) => value)).toEqual([3, 5]);
  });

  it('are limited to the map view when the service has too many', async () => {
    answer = (url) => {
      const isInView = decodeURIComponent(url).includes('st_within');
      return Response.json({ '@iot.count': isInView ? 600 : 9000, '@iot.nextLink': url, value: Array(100).fill(things[0]) });
    };
    const text = await addLiveFeed({ name: 'Town', kind: 'sensorThings', url: SENSORS_URL });
    expect(text).toContain('inside the map view');
    expect(drawnLayer().liveFeed?.bounds).toHaveLength(4);
    expect(drawnLayer().geojson.features).toHaveLength(500);
    expect(feedRecord(drawnLayer().liveFeed!)!.reading!.total).toBe(600);
    expect(requested).toHaveLength(2 + 5);
  });
});
