import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessionToken } from './stubs/sessions';

window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });

const STORED = {
  viewtopia_auth: JSON.stringify({ user: { name: 'ada' }, token: sessionToken('ada') }),
  'viewtopia-app': JSON.stringify({ state: { renderer: 'cesium', basemap: 'dark' }, version: 0 }),
  'viewtopia-annotations': JSON.stringify([{ id: 'a', label: 'Private note', color: 'red', lat: 1, lng: 2, createdAt: 3 }]),
};

async function storesAt(path: string) {
  history.replaceState(null, '', path);
  vi.resetModules();
  const [{ useAuthStore }, { useAppStore }, { useAnnotationStore }] = await Promise.all([
    import('../../src/features/auth/store'),
    import('../../src/store/app'),
    import('../../src/store/annotations'),
  ]);
  return { useAuthStore, useAppStore, useAnnotationStore };
}

describe('a public page in the browser of a signed-in person', () => {
  beforeEach(() => {
    localStorage.clear();
    for (const [key, value] of Object.entries(STORED)) localStorage.setItem(key, value);
  });
  afterEach(() => history.replaceState(null, '', '/'));

  it('has no session, settings or annotations of the person, and stores nothing', async () => {
    const { useAuthStore, useAppStore, useAnnotationStore } = await storesAt('/twin/harbour');
    expect(useAuthStore.getState()).toMatchObject({ loggedIn: false, token: null, user: null, lastUserId: null });
    expect(useAppStore.getState().renderer).toBe('maplibre');
    expect(useAnnotationStore.getState().annotations).toEqual([]);

    useAppStore.getState().setBasemap('positron');
    useAnnotationStore.getState().addAnnotation({ id: 'b', label: 'x', color: 'red', lat: 1, lng: 2, createdAt: 3 });
    useAuthStore.getState().logout();
    expect({ ...localStorage }).toEqual(STORED);
  });

  it('leaves the session of the other pages alone', async () => {
    const { useAuthStore, useAppStore, useAnnotationStore } = await storesAt('/');
    expect(useAuthStore.getState().loggedIn).toBe(true);
    expect(useAppStore.getState().renderer).toBe('cesium');
    expect(useAnnotationStore.getState().annotations).toHaveLength(1);
  });
});
