import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../src/features/auth/store';
import { fetchElevations } from '../../src/lib/elevationProfile';

const fetchMock = vi.fn();
const line = (count: number): [number, number][] =>
  Array.from({ length: count }, (_, index) => [7 + index / 1000, 46.5]);

const answer = (body: string, status: number) => fetchMock.mockResolvedValue(new Response(body, { status }));

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  useAuthStore.setState({ token: 'a-session' });
});

afterEach(() => {
  vi.unstubAllGlobals();
  useAuthStore.setState({ token: null });
});

describe('heights along a line', () => {
  it('come from tiletopia with the session, longitude first', async () => {
    answer(JSON.stringify({ points: [{ elevation_m: 12.5 }, { elevation_m: 14 }] }), 200);

    const heights = await fetchElevations([[7.4212346, 43.7], [-7.5, -43.8]]);

    expect(heights).toEqual([12.5, 14]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/tiles/v1/elevation/profile?path=7.421235,43.700000;-7.500000,-43.800000');
    expect(init.headers).toEqual({ Authorization: 'Bearer a-session' });
  });

  it('take one request for the longest line a panel samples, and more for a longer list', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      const points = url.split(';').map((_, index) => ({ elevation_m: index }));
      return new Response(JSON.stringify({ points }), { status: 200 });
    });
    expect(await fetchElevations(line(201))).toHaveLength(201);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const heights = await fetchElevations(line(450));
    expect(heights).toHaveLength(450);
    expect(heights[300]).toBe(0);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('are refused without an account before anything is sent', async () => {
    useAuthStore.setState({ token: null });
    await expect(fetchElevations(line(2))).rejects.toThrow('Sign in to read heights from the terrain.');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [404, 'no elevation data staged for this location (43, 7)', 'This server has no terrain for part of that line.'],
    [503, 'SRTM tile N43E007 could not be fetched', 'could not be downloaded'],
    [400, 'the line crosses 17 cells of one degree', 'the line crosses 17 cells of one degree'],
    [502, '<html>', 'HTTP 502'],
  ])('are refused with a reason on HTTP %i', async (status, body, reason) => {
    answer(body, status);
    await expect(fetchElevations(line(2))).rejects.toThrow(reason);
  });
});
