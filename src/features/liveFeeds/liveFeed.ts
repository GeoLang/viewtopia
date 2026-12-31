import type { LayerBounds } from '../../hooks/agentLayerBounds';

export type LiveFeedKind = 'gtfsRealtime' | 'sensorThings';

export interface LiveFeed {
  kind: LiveFeedKind;
  url: string;
  // only the sensors inside are read
  bounds?: LayerBounds;
}

export interface SensorReading {
  datastream: string;
  // the observed property, or the datastream when two of a sensor observe the same
  label: string;
  unit: string;
  value: string | number | null;
  time: number | null;
  // the address of the earlier values
  observationsUrl: string;
}

interface FeedAtTime {
  features: GeoJSON.Feature[];
  oldCount: number;
  isOld: boolean;
}

export interface FeedReading {
  newestTime: number | null;
  total: number;
  cacheSeconds: number;
  at: (now: number) => FeedAtTime;
  // by the address of the sensor
  sensorReadings?: Map<string, SensorReading[]>;
}

export const feedKey = (feed: LiveFeed) => JSON.stringify([feed.kind, feed.url, feed.bounds ?? null]);

export const NO_FEATURES: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

export async function requestFeed(url: string, signal?: AbortSignal): Promise<Response> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`The address answered HTTP ${response.status}.`);
  return response;
}

export function cacheSeconds(response: Response): number {
  const maximumAge = /max-age=(\d+)/.exec(response.headers.get('Cache-Control') ?? '');
  return maximumAge ? Number(maximumAge[1]) : 0;
}

export function feedFailure(failure: unknown): string {
  // fetch throws a TypeError without a reason when the server does not allow other sites
  if (failure instanceof TypeError) {
    return 'The server does not answer, or it does not let a page on another site read it.';
  }
  if (failure instanceof DOMException && failure.name === 'TimeoutError') return 'The server took too long.';
  return failure instanceof Error ? failure.message : String(failure);
}
