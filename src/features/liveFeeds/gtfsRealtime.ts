import type { PbfReader } from 'pbf';
import { cacheSeconds, requestFeed, type FeedReading, type LiveFeed } from './liveFeed';

const VEHICLE_OLD_AFTER_MILLISECONDS = 5 * 60_000;

// gtfs-realtime numbers these from 0
const STOP_STATUSES = ['arriving at the stop', 'at the stop', 'on the way to the stop'];
const OCCUPANCIES = [
  'empty',
  'many seats free',
  'few seats free',
  'standing room only',
  'little standing room',
  'full',
  'takes no passengers',
  'no data',
  'takes no passengers',
];
const DIFFERENTIAL = 1;

interface Vehicle {
  id?: string;
  label?: string;
  route?: string;
  trip?: string;
  stop?: string;
  status?: number;
  occupancy?: number;
  latitude?: number;
  longitude?: number;
  bearing?: number;
  metresPerSecond?: number;
  seconds?: number;
}

interface VehicleFeed {
  seconds: number;
  incrementality: number;
  entityCount: number;
  vehicles: Vehicle[];
}

function readHeaderField(tag: number, feed: VehicleFeed, reader: PbfReader): void {
  if (tag === 2) feed.incrementality = reader.readVarint();
  else if (tag === 3) feed.seconds = reader.readVarint();
}

function readTripField(tag: number, vehicle: Vehicle, reader: PbfReader): void {
  if (tag === 1) vehicle.trip = reader.readString();
  else if (tag === 5) vehicle.route = reader.readString();
}

function readPositionField(tag: number, vehicle: Vehicle, reader: PbfReader): void {
  if (tag === 1) vehicle.latitude = reader.readFloat();
  else if (tag === 2) vehicle.longitude = reader.readFloat();
  else if (tag === 3) vehicle.bearing = reader.readFloat();
  else if (tag === 5) vehicle.metresPerSecond = reader.readFloat();
}

function readDescriptorField(tag: number, vehicle: Vehicle, reader: PbfReader): void {
  if (tag === 1) vehicle.id = reader.readString();
  else if (tag === 2) vehicle.label = reader.readString();
}

function readVehicleField(tag: number, vehicle: Vehicle, reader: PbfReader): void {
  if (tag === 1) reader.readMessage(readTripField, vehicle);
  else if (tag === 2) reader.readMessage(readPositionField, vehicle);
  else if (tag === 4) vehicle.status = reader.readVarint();
  else if (tag === 5) vehicle.seconds = reader.readVarint();
  else if (tag === 7) vehicle.stop = reader.readString();
  else if (tag === 8) reader.readMessage(readDescriptorField, vehicle);
  else if (tag === 9) vehicle.occupancy = reader.readVarint();
}

function readEntityField(tag: number, vehicles: Vehicle[], reader: PbfReader): void {
  if (tag === 4) vehicles.push(reader.readMessage(readVehicleField, {}));
}

function readFeedField(tag: number, feed: VehicleFeed, reader: PbfReader): void {
  if (tag === 1) reader.readMessage(readHeaderField, feed);
  else if (tag === 2) {
    feed.entityCount += 1;
    reader.readMessage(readEntityField, feed.vehicles);
  }
}

// a feed starts with field 1, the header, as a message
const FIRST_BYTE = 0x0a;

export async function decodeVehicleFeed(bytes: Uint8Array): Promise<VehicleFeed> {
  if (bytes[0] !== FIRST_BYTE) throw new Error('The address did not answer with a GTFS-Realtime feed.');
  const { PbfReader } = await import('pbf');
  return new PbfReader(bytes).readFields(readFeedField, { seconds: 0, incrementality: 0, entityCount: 0, vehicles: [] });
}

// some feeds send 0, 0 for a vehicle without a position
const hasPosition = ({ latitude, longitude }: Vehicle) =>
  latitude !== undefined &&
  longitude !== undefined &&
  (latitude !== 0 || longitude !== 0) &&
  Math.abs(latitude) <= 90 &&
  Math.abs(longitude) <= 180;

const oneDecimal = (value: number) => Math.round(value * 10) / 10;

function vehicleFeature(vehicle: Vehicle, seconds: number): GeoJSON.Feature {
  const { id, label, route, trip, stop, status, occupancy, bearing, metresPerSecond } = vehicle;
  const properties = {
    route,
    vehicle: label ?? id,
    trip,
    stop,
    status: status === undefined ? undefined : STOP_STATUSES[status],
    speed_kmh: metresPerSecond === undefined ? undefined : oneDecimal(metresPerSecond * 3.6),
    bearing: bearing === undefined ? undefined : oneDecimal(bearing),
    occupancy: occupancy === undefined ? undefined : OCCUPANCIES[occupancy],
    time: new Date(seconds * 1000).toISOString().replace('.000Z', 'Z'),
  };
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [vehicle.longitude!, vehicle.latitude!] },
    properties: Object.fromEntries(Object.entries(properties).filter(([, value]) => value !== undefined && value !== '')),
  };
}

export async function readVehiclePositions({ url }: LiveFeed, signal: AbortSignal): Promise<FeedReading> {
  const response = await requestFeed(url, signal);
  const feed = await decodeVehicleFeed(new Uint8Array(await response.arrayBuffer()));
  if (feed.seconds === 0) throw new Error('The feed does not say when it was written.');
  if (feed.incrementality === DIFFERENTIAL) throw new Error('The feed sends changes only, which the viewer does not read.');
  if (feed.entityCount > 0 && feed.vehicles.length === 0) {
    throw new Error('The feed has no vehicle positions. Agencies publish trip updates and alerts at other addresses.');
  }
  const vehicles = feed.vehicles.filter(hasPosition).map((vehicle) => {
    const seconds = vehicle.seconds || feed.seconds;
    return { time: seconds * 1000, feature: vehicleFeature(vehicle, seconds) };
  });
  return {
    newestTime: feed.seconds * 1000,
    total: vehicles.length,
    cacheSeconds: cacheSeconds(response),
    at: (now) => {
      const current = vehicles.filter(({ time }) => now - time <= VEHICLE_OLD_AFTER_MILLISECONDS);
      return {
        features: current.map(({ feature }) => feature),
        oldCount: vehicles.length - current.length,
        isOld: now - feed.seconds * 1000 > VEHICLE_OLD_AFTER_MILLISECONDS,
      };
    },
  };
}
