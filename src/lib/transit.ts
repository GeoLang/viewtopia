import { latLonPairs, request, TravelTimeError } from './travelTime';

const FEEDS_URL = '/api/transit/feeds';
const PLAN_URL = '/api/transit/plan';
const SERVICE_UNAVAILABLE = 503;
const LATEST_ARRIVAL_AFTER_FIRST_MS = 60 * 60 * 1000;

export interface TransitService {
  timeZone: string | null;
  problem: string | null;
}

export interface TransitPlace {
  name: string | null;
  lat: number;
  lon: number;
}

interface TransitLegTimes {
  // itinera times are local with an offset, 2026-12-22T08:30:00-05:00
  departure: string;
  arrival: string;
  geometry: GeoJSON.Position[];
}

export interface TransitWalk extends TransitLegTimes {
  kind: 'walk';
  distance_m: number;
  from: TransitPlace;
  to: TransitPlace;
}

export interface TransitRide extends TransitLegTimes {
  kind: 'ride';
  route: {
    short_name: string | null;
    long_name: string | null;
    color: string | null;
    agency: string;
  };
  headsign: string | null;
  headway_s: number | null;
  from: TransitPlace & { pickup_type: number };
  to: TransitPlace & { drop_off_type: number };
  stops_between: TransitPlace[];
}

export type TransitLeg = TransitWalk | TransitRide;

export interface TransitJourney {
  departure: string;
  arrival: string;
  duration_s: number;
  rides: number;
  legs: TransitLeg[];
}

export async function transitService(): Promise<TransitService | null> {
  try {
    const body = (await request(FEEDS_URL)) as {
      timezone: string | null;
      load_error: string | null;
      feeds: unknown[];
    };
    if (body.load_error) return { timeZone: null, problem: body.load_error };
    return body.feeds.length > 0 ? { timeZone: body.timezone, problem: null } : null;
  } catch (error) {
    if (error instanceof TravelTimeError && error.status === SERVICE_UNAVAILABLE) {
      return { timeZone: null, problem: error.message };
    }
    return null;
  }
}

export async function planTransit(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
  departure: string,
): Promise<TransitJourney[]> {
  const params = new URLSearchParams({
    from: `${from.lat},${from.lng}`,
    to: `${to.lat},${to.lng}`,
    departure,
  });
  const body = (await request(`${PLAN_URL}?${params}`)) as { journeys: TransitJourney[] };
  return body.journeys.map((journey) => ({
    ...journey,
    legs: journey.legs.map((leg) => ({ ...leg, geometry: latLonPairs(leg.geometry) })),
  }));
}

export function localTimeIn(timeZone: string): string {
  // the swedish date format is iso 8601, 2026-12-22 08:30
  return new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short', timeStyle: 'short' })
    .format(new Date())
    .replace(' ', 'T');
}

export function withoutLateArrivals(journeys: TransitJourney[]): TransitJourney[] {
  const arrivals = journeys.map((journey) => Date.parse(journey.arrival));
  const latest = Math.min(...arrivals) + LATEST_ARRIVAL_AFTER_FIRST_MS;
  return journeys.filter((_, index) => arrivals[index] <= latest);
}
