import {
  latLonPairs,
  request,
  TravelTimeError,
  type ServiceArea,
  type TravelPoint,
} from './travelTime';

const FEEDS_URL = '/api/transit/feeds';
const PLAN_URL = '/api/transit/plan';
const ISOCHRONE_URL = '/api/transit/isochrone';
const NOT_FOUND = 404;
const SERVICE_UNAVAILABLE = 503;
const HOUR_MS = 60 * 60 * 1000;
const MINUTE_LENGTH = 'YYYY-MM-DDTHH:MM'.length;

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
    // itinera keeps the feeds loaded before when a new zip does not load
    if (body.feeds.length > 0) return { timeZone: body.timezone, problem: null };
    return body.load_error ? { timeZone: null, problem: body.load_error } : null;
  } catch (error) {
    if (error instanceof TravelTimeError && error.status === SERVICE_UNAVAILABLE) {
      return { timeZone: null, problem: error.message };
    }
    return null;
  }
}

export async function transitServiceArea(
  centre: TravelPoint,
  maxSeconds: number,
  departure: string,
): Promise<ServiceArea> {
  const params = new URLSearchParams({
    lat: String(centre.lat),
    lon: String(centre.lon),
    departure,
    max_seconds: String(maxSeconds),
  });
  const body = (await request(`${ISOCHRONE_URL}?${params}`)) as {
    reachable_nodes: number;
    areas: number[][][][];
  };
  if (body.areas.length === 0) {
    throw new TravelTimeError(0, `nothing reachable within ${maxSeconds} s of that point`);
  }
  return {
    maxSeconds,
    reachableNodes: body.reachable_nodes,
    geometry: {
      type: 'MultiPolygon',
      coordinates: body.areas.map((rings) => rings.map(latLonPairs)),
    },
  };
}

export type TripTime = 'departure' | 'arrival';

export interface TripRequest {
  from: { lat: number; lng: number };
  to: { lat: number; lng: number };
  timeIs: TripTime;
  time: string;
}

export interface TripPlan {
  request: TripRequest;
  found: TransitJourney[];
  departuresUntil: string;
}

async function journeysFor({ from, to }: TripRequest, times: Record<string, string>) {
  const params = new URLSearchParams({
    from: `${from.lat},${from.lng}`,
    to: `${to.lat},${to.lng}`,
    ...times,
  });
  const body = (await request(`${PLAN_URL}?${params}`)) as { journeys: TransitJourney[] };
  return body.journeys.map((journey) => ({
    ...journey,
    legs: journey.legs.map((leg) => ({ ...leg, geometry: latLonPairs(leg.geometry) })),
  }));
}

export async function planTransit(request: TripRequest): Promise<TripPlan> {
  const found = await journeysFor(request, { [request.timeIs]: request.time });
  return { request, found, departuresUntil: request.time };
}

export async function withNextHour(plan: TripPlan): Promise<TripPlan> {
  const departure = plan.departuresUntil;
  const departuresUntil = new Date(Date.parse(`${departure}Z`) + HOUR_MS)
    .toISOString()
    .slice(0, MINUTE_LENGTH);
  const later = await journeysFor(plan.request, { departure, window_minutes: '60' }).catch(
    (error) => {
      if (error instanceof TravelTimeError && error.status === NOT_FOUND) return [];
      throw error;
    },
  );
  // itinera repeats the walk without a ride in every answer
  const rides = later.filter((journey) => journey.rides > 0);
  return { ...plan, found: withoutWorse([...plan.found, ...rides]), departuresUntil };
}

const departs = (journey: TransitJourney) => Date.parse(journey.departure);
const arrives = (journey: TransitJourney) => Date.parse(journey.arrival);

function withoutWorse(journeys: TransitJourney[]): TransitJourney[] {
  return journeys
    .filter(
      (journey, index) =>
        !journeys.some((other, otherIndex) => {
          const isAsGood =
            departs(other) >= departs(journey) &&
            arrives(other) <= arrives(journey) &&
            other.rides <= journey.rides;
          const isTheSame =
            departs(other) === departs(journey) &&
            arrives(other) === arrives(journey) &&
            other.rides === journey.rides;
          return isAsGood && (isTheSame ? otherIndex < index : true);
        }),
    )
    .sort((first, second) => arrives(first) - arrives(second));
}

export function tripsWorthShowing({ request, found, departuresUntil }: TripPlan): TransitJourney[] {
  if (request.timeIs === 'arrival') {
    const latestDeparture = Math.max(...found.map(departs));
    return found.filter((journey) => departs(journey) >= latestDeparture - HOUR_MS);
  }
  const earliestArrival = Math.min(...found.map(arrives));
  return found.filter((journey) => {
    if (arrives(journey) <= earliestArrival + HOUR_MS) return true;
    const isInTheHoursAdded = journey.departure.slice(0, MINUTE_LENGTH) < departuresUntil;
    return (
      isInTheHoursAdded &&
      !found.some(
        (other) =>
          departs(other) >= departs(journey) && arrives(other) < arrives(journey) - HOUR_MS,
      )
    );
  });
}

export function localTimeIn(timeZone: string): string {
  // the swedish date format is iso 8601, 2026-12-22 08:30
  return new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short', timeStyle: 'short' })
    .format(new Date())
    .replace(' ', 'T');
}
