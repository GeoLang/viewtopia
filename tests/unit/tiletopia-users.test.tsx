import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../src/features/auth/store';
import { useUserNames } from '../../src/lib/tiletopiaUsers';

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();

function idsOfRequest(url: string): string[] {
  return (new URL(url, 'http://viewer.test').searchParams.get('ids') ?? '').split(',');
}

beforeEach(() => {
  useAuthStore.setState({ token: 'jwt-token' });
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  useAuthStore.setState({ token: null });
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('splits a list at the most ids tiletopia takes and signs each request', async () => {
  fetchMock.mockImplementation(async (url) =>
    Response.json(Object.fromEntries(idsOfRequest(url).map((id) => [id, `name of ${id}`]))),
  );
  const userIds = Array.from({ length: 101 }, (_, index) => `user-${index}`);
  const { result } = renderHook(() => useUserNames([...userIds, ...userIds]));

  await waitFor(() => expect(result.current.size).toBe(101));
  expect(result.current.get('user-100')).toBe('name of user-100');
  expect(fetchMock.mock.calls.map(([url]) => idsOfRequest(url).length)).toEqual([100, 1]);
  for (const [, init] of fetchMock.mock.calls) {
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer jwt-token');
  }
});

it('leaves every id without a name when tiletopia refuses', async () => {
  const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
  fetchMock.mockResolvedValue(new Response('', { status: 404 }));
  const { result } = renderHook(() => useUserNames(['user-1']));

  await waitFor(() => expect(warned).toHaveBeenCalled());
  expect(result.current.size).toBe(0);
});
