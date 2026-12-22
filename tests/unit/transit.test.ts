import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  localTimeIn,
  planTransit,
  transitService,
  withoutLateArrivals,
  type TransitJourney,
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

describe('planTransit', () => {
  it('sends local time without an offset and turns the lines into lon, lat', async () => {
    const fetchMock = answer({ journeys: [{ legs: [{ kind: 'walk', geometry: [[43.7, 7.4], [43.8, 7.5]] }] }] });

    const [journey] = await planTransit(
      { lat: 43.7, lng: 7.4 },
      { lat: 43.8, lng: 7.5 },
      '2026-12-22T08:30',
    );

    const url = new URL(fetchMock.mock.calls[0][0], 'http://viewer');
    expect(url.pathname).toBe('/api/transit/plan');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      from: '43.7,7.4',
      to: '43.8,7.5',
      departure: '2026-12-22T08:30',
    });
    expect(journey.legs[0].geometry).toEqual([[7.4, 43.7], [7.5, 43.8]]);
  });

  it('throws the reason the server gives', async () => {
    answer({ error: 'no service on 2027-02-01' }, 400);
    const here = { lat: 0, lng: 0 };
    await expect(planTransit(here, here, '2027-02-01T08:00')).rejects.toThrow('no service on 2027-02-01');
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

describe('localTimeIn', () => {
  it('is the wall clock of the feed, not of the browser', () => {
    vi.useFakeTimers({ now: new Date('2026-12-22T03:05:00Z') });
    expect(localTimeIn('America/Toronto')).toBe('2026-12-21T22:05');
    expect(localTimeIn('Europe/Paris')).toBe('2026-12-22T04:05');
  });
});

describe('withoutLateArrivals', () => {
  const arriving = (arrival: string) => ({ arrival }) as TransitJourney;

  it('keeps arrivals up to an hour after the first one', () => {
    const first = arriving('2026-12-22T22:27:22-05:00');
    const anHourLater = arriving('2026-12-22T23:27:22-05:00');
    const overAnHourLater = arriving('2026-12-22T23:27:23-05:00');
    const afterMidnight = arriving('2026-12-23T02:42:49-05:00');
    expect(withoutLateArrivals([first, anHourLater, overAnHourLater, afterMidnight])).toEqual([
      first,
      anHourLater,
    ]);
  });
});
