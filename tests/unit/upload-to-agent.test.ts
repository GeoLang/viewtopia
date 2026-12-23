import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

import { notifications } from '@mantine/notifications';
import { uploadFileToAgent } from '../../src/features/dataSources/uploadToAgent';
import { useAuthStore } from '../../src/features/auth/store';
import { useChatStore } from '../../src/store/chat';

const TOKEN = 'jwt-abc';
const BACKEND_ID = 'sibyl-session-7';

function signIn() {
  useAuthStore.setState({ loggedIn: true, token: TOKEN, user: null, error: null });
}

function openSession(backendId?: string) {
  useChatStore.setState({
    sessions: [
      { id: 'local-1', name: 'Session 1', messages: [], createdAt: 0, updatedAt: 0, backendId },
    ],
    activeSessionId: 'local-1',
  });
}

function shownMessages(): string[] {
  return vi.mocked(notifications.show).mock.calls.map(([shown]) => String(shown.message));
}

function sentBody(): FormData {
  const [, init] = vi.mocked(fetch).mock.calls[0];
  return init?.body as FormData;
}

beforeEach(() => {
  vi.mocked(notifications.show).mockClear();
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })));
  useAuthStore.setState({ loggedIn: false, token: null, user: null, error: null });
  useChatStore.setState({ sessions: [], activeSessionId: null });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('uploadFileToAgent', () => {
  it('posts the file and the backend thread id with the bearer', async () => {
    signIn();
    openSession(BACKEND_ID);
    const file = new File(['{"type":"FeatureCollection","features":[]}'], 'sites.geojson');

    await uploadFileToAgent(file);

    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe('/agent/upload');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({ Authorization: `Bearer ${TOKEN}` });
    expect(sentBody().get('file')).toBe(file);
    expect(sentBody().get('thread_id')).toBe(BACKEND_ID);
  });

  it('sends no thread id when the session has never reached sibyl', async () => {
    signIn();
    openSession(undefined);

    await uploadFileToAgent(new File(['a,b\n1,2\n'], 'points.csv'));

    expect(sentBody().has('thread_id')).toBe(false);
  });

  it('asks for a sign in instead of sending without a token', async () => {
    openSession(BACKEND_ID);

    await uploadFileToAgent(new File(['{}'], 'sites.geojson'));

    expect(fetch).not.toHaveBeenCalled();
    expect(shownMessages()).toEqual([expect.stringMatching(/sites\.geojson.*sign in/)]);
  });

  it('sends nothing for a format the upload route cannot read', async () => {
    signIn();
    openSession(BACKEND_ID);

    await uploadFileToAgent(new File(['<kml/>'], 'route.kml'));

    expect(fetch).not.toHaveBeenCalled();
  });

  it('shows the reason the route gives for a refusal', async () => {
    signIn();
    openSession(BACKEND_ID);
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"detail":"too many layers"}', { status: 400 })));

    await expect(uploadFileToAgent(new File(['{}'], 'sites.geojson'))).resolves.toBeUndefined();

    expect(shownMessages()).toEqual([expect.stringContaining('too many layers')]);
  });

  it('says when the file was stored and the chat session was not told', async () => {
    signIn();
    openSession(BACKEND_ID);
    const answer = { filename: 'sites.geojson', notify_error: 'The chat session has expired' };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(answer))));

    await uploadFileToAgent(new File(['{}'], 'sites.geojson'));

    expect(shownMessages()).toEqual([
      expect.stringMatching(/sites\.geojson was uploaded.*The chat session has expired/),
    ]);
  });

  it('says so when the request never lands', async () => {
    signIn();
    openSession(BACKEND_ID);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline');
      }),
    );

    await expect(uploadFileToAgent(new File(['{}'], 'sites.geojson'))).resolves.toBeUndefined();

    expect(shownMessages()).toEqual([expect.stringContaining('sites.geojson')]);
  });
});
