import { getViewBounds } from '../../lib/viewBounds';
import { randomUuid } from '../../lib/randomUuid';
import { inRangeFeatures, useAgentLayerStore } from '../../store/agentLayers';
import { changeLayers } from '../../store/layerHistory';
import { feedRecord, readFeed } from './feedStore';
import { NO_FEATURES, type LiveFeed, type LiveFeedKind } from './liveFeed';
import { countSensors, hasFilter, MOST_SENSORS } from './sensorThings';

const FEED_COLORS: Record<LiveFeedKind, string> = { gtfsRealtime: '#f97316', sensorThings: '#22c55e' };
const POINT_SIZE = 6;

async function sensorsToRead(feed: LiveFeed): Promise<LiveFeed> {
  const total = await countSensors(feed);
  if (total === 0) throw new Error('The service has no sensors that match.');
  if (total <= MOST_SENSORS || hasFilter(feed.url)) return feed;
  const { west, south, east, north } = getViewBounds();
  const inView: LiveFeed = { ...feed, bounds: [west, south, east, north] };
  if ((await countSensors(inView)) === 0) {
    throw new Error(
      `The service has ${total.toLocaleString()} sensors, too many to draw at once, and none are inside the map view. Move the map to the place you need and add it again.`,
    );
  }
  return inView;
}

export interface NewLiveFeed {
  name: string;
  kind: LiveFeedKind;
  url: string;
  attribution?: string;
}

export async function addLiveFeed({ name, kind, url, attribution }: NewLiveFeed): Promise<string> {
  if (!/^(https?:\/\/|\/)/.test(url)) throw new Error('The address must start with https://');
  const feed = kind === 'sensorThings' ? await sensorsToRead({ kind, url }) : { kind, url };
  await readFeed(feed, new AbortController().signal);
  const record = feedRecord(feed);
  if (record?.problem) throw new Error(record.problem);
  const { features } = record!.reading!.at(Date.now());
  const geojson = inRangeFeatures({ ...NO_FEATURES, features });
  changeLayers(() =>
    useAgentLayerStore.getState().addLayer(
      {
        id: randomUuid(),
        name,
        color: FEED_COLORS[kind],
        style: { radius: POINT_SIZE },
        geojson,
        liveFeed: feed,
        ...(attribution ? { attribution } : {}),
      },
      geojson.features.length > 0 && !feed.bounds,
    ),
  );
  return feed.bounds ? `Added ${name}. Only the sensors inside the map view were added.` : `Added ${name}`;
}
