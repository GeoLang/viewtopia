import { create } from 'zustand';
import { readVehiclePositions } from './gtfsRealtime';
import { feedFailure, feedKey, type FeedReading, type LiveFeed, type LiveFeedKind } from './liveFeed';
import { readSensors } from './sensorThings';

interface FeedKindSettings {
  label: string;
  noun: string;
  read: (feed: LiveFeed, signal: AbortSignal) => Promise<FeedReading>;
  secondsBetweenReads: number;
}

export const FEED_KINDS: Record<LiveFeedKind, FeedKindSettings> = {
  gtfsRealtime: {
    label: 'Vehicle positions (GTFS-Realtime)',
    noun: 'vehicles',
    read: readVehiclePositions,
    secondsBetweenReads: 15,
  },
  sensorThings: {
    label: 'Sensors (OGC SensorThings)',
    noun: 'sensors',
    read: readSensors,
    secondsBetweenReads: 60,
  },
};

const LONGEST_ANSWER_MILLISECONDS = 30_000;
const LONGEST_RETRY_SECONDS = 300;
export const CHECK_MILLISECONDS = 15_000;

export interface FeedRecord {
  reading: FeedReading | null;
  // why the last read failed
  problem: string | null;
  failures: number;
  startedAt: number;
  nextReadAt: number;
  checkedAt: number;
}

export const useFeedStore = create<Record<string, FeedRecord>>(() => ({}));

export const feedRecord = (feed: LiveFeed): FeedRecord | undefined => useFeedStore.getState()[feedKey(feed)];

export async function readFeed(feed: LiveFeed, stopped: AbortSignal): Promise<void> {
  const { read, secondsBetweenReads } = FEED_KINDS[feed.kind];
  const startedAt = Date.now();
  const { reading: lastReading, problem, failures } = feedRecord(feed) ?? { reading: null, problem: null, failures: 0 };
  const store = (record: Pick<FeedRecord, 'reading' | 'problem' | 'failures'>, waitSeconds: number) => {
    const now = Date.now();
    useFeedStore.setState({
      [feedKey(feed)]: { ...record, startedAt, checkedAt: now, nextReadAt: now + waitSeconds * 1000 },
    });
  };
  // a layer hidden and shown again during a read does not start another at once
  store({ reading: lastReading, problem, failures }, CHECK_MILLISECONDS / 1000);
  try {
    const signal = AbortSignal.any([stopped, AbortSignal.timeout(LONGEST_ANSWER_MILLISECONDS)]);
    const reading = await read(feed, signal);
    store({ reading, problem: null, failures: 0 }, Math.max(secondsBetweenReads, reading.cacheSeconds));
  } catch (failure) {
    if (stopped.aborted) return;
    store(
      { reading: lastReading, problem: feedFailure(failure), failures: failures + 1 },
      Math.min(secondsBetweenReads * 2 ** failures, LONGEST_RETRY_SECONDS),
    );
  }
}

export function retryFeeds(): void {
  const records = Object.entries(useFeedStore.getState());
  useFeedStore.setState(
    Object.fromEntries(
      records
        .filter(([, { problem }]) => problem !== null)
        .map(([key, record]) => [key, { ...record, nextReadAt: record.startedAt + CHECK_MILLISECONDS }]),
    ),
  );
}

export function isLive(record: FeedRecord): boolean {
  const { reading, problem, nextReadAt, checkedAt } = record;
  if (!reading || problem !== null) return false;
  // a browser stops the timers of a page in the background and of a sleeping computer
  const isReadInTime = Date.now() < Math.max(nextReadAt, checkedAt) + 2 * CHECK_MILLISECONDS;
  return isReadInTime && !reading.at(Date.now()).isOld;
}
