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

interface Translation {
  language: string | null;
  text: string;
}

export interface TransitAlert {
  header: Translation[];
  description: Translation[];
  url: Translation[];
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
  live: boolean;
  alerts: TransitAlert[];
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

export interface LeftOutForWheelchair {
  trips_without_information: number;
  stops_without_information: number;
  entrances_without_information: number;
  accessible_stops_without_step_free_way: number;
}

export function inViewerLanguage(translations: Translation[]): string | undefined {
  // gtfs-realtime languages are bcp 47 codes, fr or fr-CA
  const languageOf = (code: string) => code.split('-')[0].toLowerCase();
  const wanted = translations.find(
    ({ language }) => language && languageOf(language) === languageOf(navigator.language),
  );
  return (wanted ?? translations[0])?.text;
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
  wheelchair: boolean;
}

interface PlanAnswer {
  journeys: TransitJourney[];
  alerts: TransitAlert[];
  error?: string;
  left_out_for_wheelchair?: LeftOutForWheelchair;
}

export interface TripPlan {
  request: TripRequest;
  found: TransitJourney[];
  reasonForNoTrip: string | undefined;
  agencyAlerts: TransitAlert[];
  leftOutForWheelchair: LeftOutForWheelchair | undefined;
  departuresUntil: string;
}

function answerWithoutTrip(error: unknown): PlanAnswer {
  if (error instanceof TravelTimeError && error.status === NOT_FOUND) {
    const body = error.body as { error: string; alerts?: TransitAlert[] } | null;
    if (body?.alerts) return { journeys: [], alerts: body.alerts, error: body.error };
  }
  throw error;
}

async function answerFor(
  { from, to, wheelchair }: TripRequest,
  times: Record<string, string>,
): Promise<PlanAnswer> {
  const params = new URLSearchParams({
    from: `${from.lat},${from.lng}`,
    to: `${to.lat},${to.lng}`,
    ...times,
    ...(wheelchair && { wheelchair: 'true' }),
  });
  const body = await request(`${PLAN_URL}?${params}`).then(
    (answer) => answer as PlanAnswer,
    answerWithoutTrip,
  );
  const journeys = body.journeys.map((journey) => ({
    ...journey,
    legs: journey.legs.map((leg) => ({ ...leg, geometry: latLonPairs(leg.geometry) })),
  }));
  return { ...body, journeys };
}

export async function planTransit(request: TripRequest): Promise<TripPlan> {
  const answer = await answerFor(request, { [request.timeIs]: request.time });
  return {
    request,
    found: answer.journeys,
    reasonForNoTrip: answer.error,
    agencyAlerts: answer.alerts,
    leftOutForWheelchair: answer.left_out_for_wheelchair,
    departuresUntil: request.time,
  };
}

export async function withNextHour(plan: TripPlan): Promise<TripPlan> {
  const departure = plan.departuresUntil;
  const departuresUntil = new Date(Date.parse(`${departure}Z`) + HOUR_MS)
    .toISOString()
    .slice(0, MINUTE_LENGTH);
  const later = await answerFor(plan.request, { departure, window_minutes: '60' });
  // itinera repeats the walk without a ride in every answer
  const rides = later.journeys.filter((journey) => journey.rides > 0);
  return {
    ...plan,
    found: withoutWorse([...plan.found, ...rides]),
    agencyAlerts: withoutRepeats([...plan.agencyAlerts, ...later.alerts]),
    departuresUntil,
  };
}

function withoutRepeats(alerts: TransitAlert[]): TransitAlert[] {
  return [...new Map(alerts.map((alert) => [JSON.stringify(alert), alert])).values()];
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
