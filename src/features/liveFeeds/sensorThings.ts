import type { LayerBounds } from '../../hooks/agentLayerBounds';
import { cacheSeconds, requestFeed, type FeedReading, type LiveFeed, type SensorReading } from './liveFeed';

export const MOST_SENSORS = 500;
const PAGE_SIZE = 100;
const SENSOR_OLD_AFTER_MILLISECONDS = 24 * 3_600_000;
const OLD_COLOR = '#9ca3af';
const OLD_STYLE = { 'marker-color': OLD_COLOR, stroke: OLD_COLOR, fill: OLD_COLOR };

type EntityId = string | number;

interface Observation {
  result: unknown;
  phenomenonTime: string | null;
}

interface Datastream {
  '@iot.id': EntityId;
  name: string;
  unitOfMeasurement: { name?: string | null; symbol?: string | null } | null;
  ObservedProperty?: { name: string };
  Observations?: Observation[];
}

interface Thing {
  '@iot.id': EntityId;
  name: string;
  description?: string;
  Locations?: { location: GeoJSON.Geometry | GeoJSON.Feature | null }[];
  Datastreams?: Datastream[];
}

interface Page<Entity> {
  '@iot.count'?: number;
  '@iot.nextLink'?: string;
  value: Entity[];
}

const THINGS_PATH = /\/Things\/?$/;

function serviceAddress(url: string): { root: string; filter: string | null } {
  const [path, query = ''] = url.split('?');
  return {
    root: path.replace(THINGS_PATH, '').replace(/\/$/, ''),
    filter: new URLSearchParams(query).get('$filter'),
  };
}

export const hasFilter = (url: string) => serviceAddress(url).filter !== null;

function insideBounds([west, south, east, north]: LayerBounds): string {
  const corners = [[west, south], [east, south], [east, north], [west, north], [west, south]];
  const ring = corners.map((corner) => corner.map((degrees) => degrees.toFixed(5)).join(' ')).join(',');
  return `st_within(Locations/location,geography'POLYGON((${ring}))')`;
}

function thingsUrl({ url, bounds }: LiveFeed, options: Record<string, string | number>): string {
  const { root, filter } = serviceAddress(url);
  const conditions = [filter, bounds ? insideBounds(bounds) : null].filter((condition) => condition !== null);
  const query = Object.entries({
    ...options,
    ...(conditions.length > 0 ? { $filter: conditions.map((condition) => `(${condition})`).join(' and ') } : {}),
  });
  // servers read a plus sign as itself, so spaces go as %20
  return `${root}/Things?${query.map(([name, value]) => `${name}=${encodeURIComponent(value)}`).join('&')}`;
}

async function readPage<Entity>(url: string, signal?: AbortSignal): Promise<{ page: Page<Entity>; response: Response }> {
  const response = await requestFeed(url, signal);
  const page = (await response.json()) as Page<Entity>;
  if (!Array.isArray(page.value)) throw new Error('The address did not answer as a SensorThings service.');
  return { page, response };
}

export async function countSensors(feed: LiveFeed): Promise<number> {
  const { page } = await readPage<Thing>(thingsUrl(feed, { $count: 'true', $top: 1, $select: 'id' }));
  const count = page['@iot.count'];
  if (count === undefined) throw new Error('The service does not say how many sensors it has.');
  return count;
}

const NEWEST_READINGS = [
  'Locations($select=location)',
  'Datastreams($select=id,name,unitOfMeasurement;$expand=ObservedProperty($select=name),Observations($select=result,phenomenonTime;$orderby=phenomenonTime desc;$top=1))',
].join(',');

// a sensorthings time is an instant or start/end
function endOfTime(phenomenonTime: string | null | undefined): number | null {
  if (!phenomenonTime) return null;
  const time = Date.parse(phenomenonTime.split('/').at(-1) as string);
  return Number.isNaN(time) ? null : time;
}

function resultValue(result: unknown): string | number | null {
  if (result === null || result === undefined || typeof result === 'number') return result ?? null;
  return typeof result === 'string' ? result : JSON.stringify(result);
}

const entityPath = (set: string, id: EntityId) =>
  `${set}(${typeof id === 'number' ? id : `'${encodeURIComponent(id.replaceAll("'", "''"))}'`})`;

function sensorReadings(root: string, { Datastreams: datastreams = [] }: Thing): SensorReading[] {
  const properties = datastreams.map(({ name, ObservedProperty: observed }) => observed?.name ?? name);
  const isRepeated = (property: string) => properties.filter((other) => other === property).length > 1;
  return datastreams.map(({ '@iot.id': id, name, unitOfMeasurement: unit, Observations: newest = [] }, index) => ({
    datastream: name,
    label: isRepeated(properties[index]) ? name : properties[index],
    unit: unit?.symbol || unit?.name || '',
    value: resultValue(newest[0]?.result),
    time: endOfTime(newest[0]?.phenomenonTime),
    observationsUrl: `${root}/${entityPath('Datastreams', id)}/Observations`,
  }));
}

export const isOldReading = ({ time }: SensorReading, now: number) =>
  time === null || now - time > SENSOR_OLD_AFTER_MILLISECONDS;

function columnsOf(readings: SensorReading[], now: number): Record<string, string | number> {
  return Object.fromEntries(
    readings.flatMap((reading) => {
      const { label, unit, value } = reading;
      if (value === null || isOldReading(reading, now)) return [];
      return [[unit ? `${label} (${unit})` : label, value]];
    }),
  );
}

interface PlacedSensor {
  address: string;
  name: string;
  description?: string;
  geometry: GeoJSON.Geometry;
  readings: SensorReading[];
}

function placedSensor(root: string, thing: Thing): PlacedSensor[] {
  const location = thing.Locations?.find((candidate) => candidate.location)?.location;
  const geometry = location?.type === 'Feature' ? location.geometry : location;
  if (!geometry) return [];
  return [
    {
      address: `${root}/${entityPath('Things', thing['@iot.id'])}`,
      name: thing.name,
      ...(thing.description && thing.description !== thing.name ? { description: thing.description } : {}),
      geometry,
      readings: sensorReadings(root, thing),
    },
  ];
}

export const SENSOR_ADDRESS_COLUMN = 'sensor';
export const SENSOR_NAME_COLUMNS = ['name', 'description'];

function sensorFeature({ address, name, description, geometry, readings }: PlacedSensor, now: number): GeoJSON.Feature {
  const isOld = readings.every((reading) => isOldReading(reading, now));
  return {
    type: 'Feature',
    geometry,
    properties: {
      name,
      ...(description ? { description } : {}),
      ...columnsOf(readings, now),
      [SENSOR_ADDRESS_COLUMN]: address,
      ...(isOld ? OLD_STYLE : {}),
    },
  };
}

export async function readSensors(feed: LiveFeed, signal: AbortSignal): Promise<FeedReading> {
  const { root } = serviceAddress(feed.url);
  let next: string | undefined = thingsUrl(feed, {
    $count: 'true',
    $top: PAGE_SIZE,
    $select: 'id,name,description',
    $expand: NEWEST_READINGS,
  });
  const things: Thing[] = [];
  let total = 0;
  let cached = 0;
  while (next && things.length < MOST_SENSORS) {
    const { page, response }: { page: Page<Thing>; response: Response } = await readPage<Thing>(next, signal);
    things.push(...page.value);
    total = Math.max(total, page['@iot.count'] ?? 0, things.length);
    cached = cacheSeconds(response);
    next = page['@iot.nextLink'];
  }
  const sensors = things.slice(0, MOST_SENSORS).flatMap((thing) => placedSensor(root, thing));
  const times = sensors.flatMap(({ readings }) => readings.flatMap(({ time }) => (time === null ? [] : [time])));
  const newestTime = times.length > 0 ? times.reduce((newest, time) => Math.max(newest, time)) : null;
  return {
    newestTime,
    total,
    cacheSeconds: cached,
    sensorReadings: new Map(sensors.map(({ address, readings }) => [address, readings])),
    at: (now) => ({
      features: sensors.map((sensor) => sensorFeature(sensor, now)),
      oldCount: sensors.filter(({ readings }) => readings.every((reading) => isOldReading(reading, now))).length,
      isOld: newestTime === null || now - newestTime > SENSOR_OLD_AFTER_MILLISECONDS,
    }),
  };
}

export interface PastValue {
  time: number;
  value: number;
}

const HISTORY_LENGTH = 50;

export async function readHistory({ observationsUrl }: SensorReading): Promise<PastValue[]> {
  const query = `$select=result,phenomenonTime&$orderby=${encodeURIComponent('phenomenonTime desc')}&$top=${HISTORY_LENGTH}`;
  const { page } = await readPage<Observation>(`${observationsUrl}?${query}`);
  return page.value
    .flatMap(({ result, phenomenonTime }) => {
      const time = endOfTime(phenomenonTime);
      return typeof result === 'number' && time !== null ? [{ time, value: result }] : [];
    })
    .reverse();
}
