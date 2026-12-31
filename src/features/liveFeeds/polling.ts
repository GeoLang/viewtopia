import { inRangeFeatures, useAgentLayerStore, visibleLayers, type AgentLayer } from '../../store/agentLayers';
import { useLayerLoadErrorStore } from '../../store/layerLoadErrors';
import { completeFeatures } from '../featureDisplay/featureFilter';
import { CHECK_MILLISECONDS, feedRecord, readFeed, retryFeeds, useFeedStore } from './feedStore';
import { feedKey, NO_FEATURES, type FeedReading, type LiveFeed } from './liveFeed';

interface DrawnReading {
  geojson: GeoJSON.FeatureCollection;
  reading: FeedReading;
  oldCount: number;
}

type FeedLayer = AgentLayer & { liveFeed: LiveFeed };

const isFeedLayer = (layer: AgentLayer): layer is FeedLayer => layer.liveFeed !== undefined;

export function startLiveFeeds(): () => void {
  const polls = new Map<string, () => void>();
  const drawn = new Map<string, DrawnReading>();

  const shownFeedLayers = () =>
    document.visibilityState === 'visible' ? visibleLayers(useAgentLayerStore.getState().layers).filter(isFeedLayer) : [];

  const drawLayer = (id: string) => {
    // drawing one layer runs sync, which draws the others
    const layer = shownFeedLayers().find((shown) => shown.id === id);
    if (!layer) return;
    const record = feedRecord(layer.liveFeed);
    if (!record) return;
    const { setError, clearError } = useLayerLoadErrorStore.getState();
    if (record.problem === null) clearError(layer.id);
    else setError(layer.id, record.problem);

    const { reading } = record;
    if (!reading) return;
    const { features, oldCount } = reading.at(Date.now());
    const before = drawn.get(layer.id);
    const isDrawn = before?.reading === reading && before.oldCount === oldCount && before.geojson === completeFeatures(layer);
    if (isDrawn) return;
    const geojson = inRangeFeatures({ ...NO_FEATURES, features });
    drawn.set(layer.id, { geojson, reading, oldCount });
    useAgentLayerStore.getState().setLayerFeatures(layer.id, geojson);
  };

  const poll = (feed: LiveFeed): (() => void) => {
    const key = feedKey(feed);
    const stopped = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const step = async () => {
      if (Date.now() >= (feedRecord(feed)?.nextReadAt ?? 0)) await readFeed(feed, stopped.signal);
      else useFeedStore.setState((records) => ({ [key]: { ...records[key], checkedAt: Date.now() } }));
      if (stopped.signal.aborted) return;
      for (const layer of shownFeedLayers()) if (feedKey(layer.liveFeed) === key) drawLayer(layer.id);
      const untilNextRead = Math.max(0, (feedRecord(feed)?.nextReadAt ?? 0) - Date.now());
      timer = setTimeout(step, Math.min(CHECK_MILLISECONDS, untilNextRead));
    };
    void step();
    return () => {
      stopped.abort();
      clearTimeout(timer);
    };
  };

  const sync = () => {
    const shown = shownFeedLayers();
    const wanted = new Map(shown.map(({ liveFeed }) => [feedKey(liveFeed), liveFeed]));
    for (const [key, stop] of polls) {
      if (wanted.has(key)) continue;
      polls.delete(key);
      stop();
    }
    for (const { id } of shown) drawLayer(id);
    for (const [key, feed] of wanted) if (!polls.has(key)) polls.set(key, poll(feed));
  };

  const unsubscribe = useAgentLayerStore.subscribe((state, previous) => {
    if (state.layers !== previous.layers) sync();
  });
  const unsubscribeRetry = useLayerLoadErrorStore.subscribe((state, previous) => {
    if (state.reloadRequests === previous.reloadRequests) return;
    for (const stop of polls.values()) stop();
    polls.clear();
    retryFeeds();
    sync();
  });
  document.addEventListener('visibilitychange', sync);
  sync();
  return () => {
    unsubscribe();
    unsubscribeRetry();
    document.removeEventListener('visibilitychange', sync);
    for (const stop of polls.values()) stop();
  };
}
