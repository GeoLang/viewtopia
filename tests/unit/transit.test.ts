import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  inViewerLanguage,
  localTimeIn,
  planTransit,
  transitService,
  transitServiceArea,
  tripsWorthShowing,
  withNextHour,
  type TransitJourney,
  type TripPlan,
  type TripRequest,
} from '../../src/lib/transit';

const answer = (body: unknown, status = 200) => {
  const fetchMock = vi.fn(async (_url: string) => Response.json(body, { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const HERE = { lat: 43.7, lng: 7.4 };
const THERE = { lat: 43.8, lng: 7.5 };
const LEAVE_AT_HALF_PAST_EIGHT: TripRequest = {
  from: HERE,
  to: THERE,
  timeIs: 'departure',
  time: '2026-12-22T08:30',
  wheelchair: false,
};

const trip = (departure: string, arrival: string, rides = 1) =>
  ({
    departure: `2026-12-22T${departure}:00-05:00`,
    arrival: `2026-12-22T${arrival}:00-05:00`,
    rides,
    legs: [],
  }) as unknown as TransitJourney;

const alert = (text: string) => ({
  header: [{ language: 'en', text }],
  description: [],
  url: [],
});

const times = (journeys: TransitJourney[]) =>
  journeys.map((journey) => `${journey.departure.slice(11, 16)}-${journey.arrival.slice(11, 16)}`);

const sentTo = (fetchMock: ReturnType<typeof answer>) =>
  Object.fromEntries(new URL(fetchMock.mock.calls.at(-1)?.[0] ?? '', 'http://viewer').searchParams);

describe('planTransit', () => {
  it('sends local time without an offset and turns the lines into lon, lat', async () => {
    const fetchMock = answer({ alerts: [], journeys: [{ legs: [{ kind: 'walk', geometry: [[43.7, 7.4], [43.8, 7.5]] }] }] });

    const { found } = await planTransit(LEAVE_AT_HALF_PAST_EIGHT);

    const url = new URL(fetchMock.mock.calls[0][0], 'http://viewer');
    expect(url.pathname).toBe('/api/transit/plan');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      from: '43.7,7.4',
      to: '43.8,7.5',
      departure: '2026-12-22T08:30',
    });
    expect(found[0].legs[0].geometry).toEqual([[7.4, 43.7], [7.5, 43.8]]);
  });

  it('throws the reason the server gives', async () => {
    answer({ error: 'no service on 2027-02-01' }, 400);
    await expect(planTransit(LEAVE_AT_HALF_PAST_EIGHT)).rejects.toThrow(
      'no service on 2027-02-01',
    );
  });

  it('keeps the agency alerts and the reason when no trip is found, and throws any other 404', async () => {
    answer({ error: 'no trip found', alerts: [alert('Strike')] }, 404);
    const plan = await planTransit(LEAVE_AT_HALF_PAST_EIGHT);
    expect(plan).toMatchObject({
      found: [],
      reasonForNoTrip: 'no trip found',
      agencyAlerts: [alert('Strike')],
    });

    answer('not found', 404);
    await expect(planTransit(LEAVE_AT_HALF_PAST_EIGHT)).rejects.toThrow('HTTP 404');
  });

  it('asks for an arrival in place of a departure', async () => {
    const fetchMock = answer({ alerts: [], journeys: [] });

    await planTransit({ ...LEAVE_AT_HALF_PAST_EIGHT, timeIs: 'arrival', time: '2026-12-22T09:00' });

    expect(sentTo(fetchMock)).toEqual({ from: '43.7,7.4', to: '43.8,7.5', arrival: '2026-12-22T09:00' });
  });

  it('asks for step-free trips, also in the hours added, and keeps the counts of what is left out', async () => {
    const leftOut = { trips_without_information: 8, stops_without_information: 5 };
    const fetchMock = answer({ alerts: [], journeys: [], left_out_for_wheelchair: leftOut });

    const plan = await planTransit({ ...LEAVE_AT_HALF_PAST_EIGHT, wheelchair: true });
    expect(sentTo(fetchMock)).toMatchObject({ wheelchair: 'true' });
    expect(plan.leftOutForWheelchair).toEqual(leftOut);

    const extended = await withNextHour(plan);
    expect(sentTo(fetchMock)).toMatchObject({ wheelchair: 'true', window_minutes: '60' });
    expect(extended.leftOutForWheelchair).toEqual(leftOut);
  });
});

describe('transitServiceArea', () => {
  const square = [[43, 7], [43, 8], [44, 8], [44, 7], [43, 7]];
  const hole = [[43.4, 7.4], [43.6, 7.4], [43.6, 7.6], [43.4, 7.4]];

  it('turns every polygon and its holes into lon, lat', async () => {
    answer({ reachable_stops: 2, reachable_nodes: 9, areas: [[square, hole], [square]] });

    const area = await transitServiceArea({ lat: 43.7, lon: 7.4 }, 900, '2026-12-22T08:30');

    expect(area.reachableNodes).toBe(9);
    const lonLat = (ring: number[][]) => ring.map(([lat, lon]) => [lon, lat]);
    expect(area.geometry).toEqual({
      type: 'MultiPolygon',
      coordinates: [[lonLat(square), lonLat(hole)], [lonLat(square)]],
    });
  });

  it('is an error when nothing is in reach', async () => {
    answer({ reachable_stops: 0, reachable_nodes: 0, areas: [] });
    await expect(
      transitServiceArea({ lat: 43.7, lon: 7.4 }, 60, '2026-12-22T08:30'),
    ).rejects.toThrow('nothing reachable within 60 s');
  });
});

describe('transitService', () => {
  it('has a problem while the feeds load and is null without itinera', async () => {
    answer({ error: 'the transit feeds are still loading' }, 503);
    expect(await transitService()).toEqual({ timeZone: null, problem: 'the transit feeds are still loading' });

    answer('bad gateway', 502);
    expect(await transitService()).toBeNull();
  });
});

describe('transitService with a feed that did not load', () => {
  const feeds = [{ file: 'ttc.zip' }];

  it('stays available while itinera still has the feeds loaded before', async () => {
    answer({ timezone: 'America/Toronto', load_error: 'ttc.zip: trips.txt is missing', feeds });
    expect(await transitService()).toEqual({ timeZone: 'America/Toronto', problem: null });
  });

  it('has a problem when no feed ever loaded', async () => {
    answer({ timezone: null, load_error: 'ttc.zip: trips.txt is missing', feeds: [] });
    expect(await transitService()).toEqual({
      timeZone: null,
      problem: 'ttc.zip: trips.txt is missing',
    });
  });
});

describe('inViewerLanguage', () => {
  const french = { language: 'fr', text: 'Déviation' };
  const english = { language: 'en-CA', text: 'Detour' };

  it('is the text in the language of the browser, or else the first one', () => {
    vi.stubGlobal('navigator', { language: 'en-US' });
    expect(inViewerLanguage([french, english])).toBe('Detour');
    expect(inViewerLanguage([french])).toBe('Déviation');
    expect(inViewerLanguage([{ language: null, text: 'Umleitung' }])).toBe('Umleitung');
    expect(inViewerLanguage([])).toBeUndefined();
  });
});

describe('localTimeIn', () => {
  it('is the wall clock of the feed, not of the browser', () => {
    vi.useFakeTimers({ now: new Date('2026-12-22T03:05:00Z') });
    expect(localTimeIn('America/Toronto')).toBe('2026-12-21T22:05');
    expect(localTimeIn('Europe/Paris')).toBe('2026-12-22T04:05');
  });
});

describe('tripsWorthShowing', () => {
  const plan = (found: TransitJourney[], changes: Partial<TripPlan> = {}): TripPlan => ({
    request: LEAVE_AT_HALF_PAST_EIGHT,
    found,
    reasonForNoTrip: undefined,
    agencyAlerts: [],
    leftOutForWheelchair: undefined,
    departuresUntil: LEAVE_AT_HALF_PAST_EIGHT.time,
    ...changes,
  });

  it('keeps arrivals up to an hour after the first one', () => {
    const shown = tripsWorthShowing(
      plan([trip('08:31', '09:00', 3), trip('08:31', '10:00', 2), trip('09:40', '10:01', 1)]),
    );
    expect(times(shown)).toEqual(['08:31-09:00', '08:31-10:00']);
  });

  it('keeps a late arrival in the hours added, unless a trip leaving with it is an hour faster', () => {
    const found = [
      trip('08:31', '09:00', 2),
      trip('09:40', '10:15', 2),
      trip('09:35', '11:16', 1),
      trip('12:00', '12:30', 1),
    ];
    const shown = tripsWorthShowing(plan(found, { departuresUntil: '2026-12-22T10:30' }));
    expect(times(shown)).toEqual(['08:31-09:00', '09:40-10:15']);
  });

  it('keeps trips leaving up to an hour before the latest one when arriving by a time', () => {
    const request: TripRequest = { ...LEAVE_AT_HALF_PAST_EIGHT, timeIs: 'arrival' };
    const found = [trip('07:50', '08:28', 3), trip('06:50', '08:20', 2), trip('06:49', '06:55', 1)];
    expect(times(tripsWorthShowing(plan(found, { request })))).toEqual([
      '07:50-08:28',
      '06:50-08:20',
    ]);
  });
});

describe('withNextHour', () => {
  const plan: TripPlan = {
    request: LEAVE_AT_HALF_PAST_EIGHT,
    found: [trip('08:33', '09:01', 2), trip('08:39', '09:03', 1), trip('08:30', '09:30', 0)],
    reasonForNoTrip: undefined,
    agencyAlerts: [],
    leftOutForWheelchair: undefined,
    departuresUntil: LEAVE_AT_HALF_PAST_EIGHT.time,
  };

  it('adds the departures of the next hour and drops the trips a later one replaces', async () => {
    const fetchMock = answer({
      alerts: [],
      journeys: [
        trip('08:37', '09:01', 2),
        trip('08:39', '09:03', 1),
        trip('09:10', '09:40', 1),
        trip('08:30', '09:30', 0),
      ],
    });

    const extended = await withNextHour(plan);

    expect(sentTo(fetchMock)).toMatchObject({ departure: '2026-12-22T08:30', window_minutes: '60' });
    expect(times(extended.found)).toEqual(['08:37-09:01', '08:39-09:03', '08:30-09:30', '09:10-09:40']);
    expect(extended.departuresUntil).toBe('2026-12-22T09:30');

    await withNextHour({ ...extended, departuresUntil: '2026-12-22T23:30' });
    expect(sentTo(fetchMock)).toMatchObject({ departure: '2026-12-22T23:30' });
  });

  it('adds the agency alerts of the next hour once, also when it has no trip', async () => {
    answer({ error: 'no trip found', alerts: [alert('Strike'), alert('Storm')] }, 404);
    const extended = await withNextHour({ ...plan, agencyAlerts: [alert('Strike')] });
    expect(extended.agencyAlerts).toEqual([alert('Strike'), alert('Storm')]);
  });

  it('moves on over an hour without a departure, and throws any other failure', async () => {
    answer({ error: 'no trip found', alerts: [] }, 404);
    const extended = await withNextHour(plan);
    expect(times(extended.found)).toEqual(times(plan.found).slice());
    expect(extended.departuresUntil).toBe('2026-12-22T09:30');

    answer({ error: 'no service on 2027-01-03' }, 400);
    await expect(withNextHour(plan)).rejects.toThrow('no service on 2027-01-03');
  });
});
