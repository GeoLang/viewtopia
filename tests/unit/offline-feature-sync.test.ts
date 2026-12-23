import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// jsdom has no indexeddb and fake-indexeddb is not a dependency, so the stores
// are the seam: the queue coalescing, the three-way merge and the requests the
// sync engine sends all stay real
const db = vi.hoisted(() => ({
  ops: new Map<string, { id: string; userId: string | null; createdAt: number; payload: unknown; attempts: number; type: string; resource: string; resourceId: string; lastError?: string }>(),
}));

vi.mock('../../src/offline/db', () => ({
  hasIndexedDb: () => true,
  pendingOps: {
    getAll: async () => [...db.ops.values()],
    change: async (id: string, change: (queued: unknown) => unknown) => {
      const next = change(db.ops.get(id));
      if (next) db.ops.set(id, next as never);
      else db.ops.delete(id);
    },
    remove: async (id: string) => {
      db.ops.delete(id);
    },
    updateAttempts: async (id: string, error: string) => {
      const op = db.ops.get(id);
      if (op) {
        op.attempts += 1;
        op.lastError = error;
      }
    },
  },
}));

vi.mock('../../src/offline/network', () => ({
  isOnline: () => true,
}));

const shownNotifications = vi.hoisted(() => vi.fn());
vi.mock('@mantine/notifications', () => ({ notifications: { show: shownNotifications } }));

import { useAuthStore } from '../../src/features/auth/store';
import { sessionToken } from './stubs/sessions';
import {
  initSync,
  queueFeatureUpdate,
  applyConflictResolutions,
  syncNow,
  discardPending,
  getSyncState,
} from '../../src/offline/sync';

const BRANCH_ID = '11111111-1111-1111-1111-111111111111';
const FEATURE_ID = '22222222-2222-2222-2222-222222222222';
const SECOND_FEATURE_ID = '33333333-3333-3333-3333-333333333333';
const OTHER_BRANCH_ID = '44444444-4444-4444-4444-444444444444';
const OP_ID = `feature-update-null-${BRANCH_ID}-${FEATURE_ID}`;
const SECOND_OP_ID = `feature-update-null-${BRANCH_ID}-${SECOND_FEATURE_ID}`;
const POINT: GeoJSON.Geometry = { type: 'Point', coordinates: [1, 2] };
// what geojsonToWkbHex writes for POINT
const POINT_HEX = '0101000000000000000000f03f0000000000000040';

/** What the branch held when the feature was opened. */
function opened(properties: Record<string, unknown>) {
  return { id: FEATURE_ID, properties, geometry: POINT };
}

interface Call {
  url: string;
  method: string;
  authorization: string | null;
  body: unknown;
}

/** ptolemy holding `head` at the branch head, and every call it received. */
function serveBranch(head: Record<string, unknown> | null) {
  const calls: Call[] = [];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    calls.push({
      url,
      method: init?.method ?? 'GET',
      authorization: headers.get('Authorization'),
      body: init?.body ? JSON.parse(init.body as string) : undefined,
    });
    if (!init?.method || init.method === 'GET') {
      if (!head) return { ok: false, status: 404, statusText: 'Not Found' } as Response;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          feature_id: FEATURE_ID,
          geometry_wkb_hex: POINT_HEX,
          properties: head,
        }),
      } as Response;
    }
    return { ok: true, status: 200, statusText: 'OK' } as Response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls };
}

const commits = (calls: Call[]) => calls.filter((c) => c.method === 'POST');

/** ptolemy holding nothing at the head and answering every commit with a failure. */
function refuseCommits(status: number, body: string) {
  const calls: Call[] = [];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({
      url,
      method: init?.method ?? 'GET',
      authorization: new Headers(init?.headers).get('Authorization'),
      body: init?.body ? JSON.parse(init.body as string) : undefined,
    });
    if (!init?.method || init.method === 'GET') {
      return { ok: false, status: 404, statusText: 'Not Found' } as Response;
    }
    return { ok: false, status, text: async () => body } as unknown as Response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls };
}

async function queueEdit(featureId = FEATURE_ID) {
  await queueFeatureUpdate(BRANCH_ID, { id: featureId, properties: { name: 'mine' } }, null);
}

/** two queued edits, so a sync that stops at the first one is visible */
async function queueTwoEdits() {
  await queueEdit();
  await queueEdit(SECOND_FEATURE_ID);
}

beforeEach(async () => {
  db.ops.clear();
  await discardPending();
  vi.unstubAllGlobals();
  shownNotifications.mockClear();
  useAuthStore.setState({ token: 'test-token' });
});

describe('a queued edit commits to its ptolemy branch', () => {
  it('reads the branch head and commits one update operation, both authenticated', async () => {
    const base = opened({ name: 'synced' });
    const { calls } = serveBranch({ name: 'synced' });

    await queueFeatureUpdate(BRANCH_ID, {
      id: FEATURE_ID,
      properties: { name: 'mine' },
      geometry: POINT,
    }, base);
    await syncNow();

    expect(calls[0].url).toBe(`/api/v1/branches/${BRANCH_ID}/features/${FEATURE_ID}`);
    expect(calls[0].method).toBe('GET');
    expect(calls[1].url).toBe(`/api/v1/branches/${BRANCH_ID}/commit`);
    expect(calls[1].body).toMatchObject({
      author: 'viewtopia',
      operations: [
        {
          type: 'update',
          feature_id: FEATURE_ID,
          properties: { name: 'mine' },
          geometry_wkb_hex: POINT_HEX,
        },
      ],
    });
    for (const call of calls) expect(call.authorization).toBe('Bearer test-token');
    expect(db.ops.size).toBe(0);
  });

  it('carries the branch id in the queued op', async () => {
    serveBranch(null);
    await queueFeatureUpdate(BRANCH_ID, { id: FEATURE_ID, properties: { name: 'mine' } }, null);

    const op = db.ops.get(OP_ID)!;
    expect(op.type).toBe('update');
    expect(op.resource).toBe('feature');
    expect(op.resourceId).toBe(FEATURE_ID);
    expect(op.payload).toMatchObject({ branchId: BRANCH_ID, properties: { name: 'mine' } });
  });

  it('collapses repeat edits into one op and keeps the last synced state as base', async () => {
    const base = opened({ name: 'synced' });

    await queueFeatureUpdate(BRANCH_ID, { id: FEATURE_ID, properties: { name: 'first' }, geometry: POINT }, base);
    await queueFeatureUpdate(
      BRANCH_ID,
      { id: FEATURE_ID, properties: { name: 'second' }, geometry: POINT },
      opened({ name: 'first' }),
    );

    expect(db.ops.size).toBe(1);
    const payload = db.ops.get(OP_ID)!.payload as {
      base: { properties: Record<string, unknown> };
      ours: { properties: Record<string, unknown> };
    };
    expect(payload.base.properties).toEqual({ name: 'synced' });
    expect(payload.ours.properties).toEqual({ name: 'second' });
  });

  it('merges a different-property change without asking the user', async () => {
    const base = opened({ name: 'synced', kind: 'hut' });
    const { calls } = serveBranch({ name: 'synced', kind: 'shed' });

    await queueFeatureUpdate(BRANCH_ID, {
      id: FEATURE_ID,
      properties: { name: 'mine', kind: 'hut' },
      geometry: POINT,
    }, base);
    await syncNow();

    expect(getSyncState().conflicts).toEqual([]);
    expect(commits(calls)[0].body).toMatchObject({
      operations: [{ properties: { name: 'mine', kind: 'shed' } }],
    });
    expect(db.ops.size).toBe(0);
  });

  it('commits an edit to a feature the branch does not hold yet', async () => {
    const { calls } = serveBranch(null);

    await queueFeatureUpdate(BRANCH_ID, { id: FEATURE_ID, properties: { name: 'mine' } }, null);
    await syncNow();

    expect(commits(calls)).toHaveLength(1);
    expect(getSyncState().conflicts).toEqual([]);
    expect(db.ops.size).toBe(0);
  });

  it('sends properties alone when the edit has no geometry', async () => {
    const { calls } = serveBranch(null);

    await queueFeatureUpdate(BRANCH_ID, { id: FEATURE_ID, properties: { name: 'mine' } }, null);
    await syncNow();

    const operation = (commits(calls)[0].body as { operations: Record<string, unknown>[] })
      .operations[0];
    expect(operation).not.toHaveProperty('geometry_wkb_hex');
  });

  it('sends the edits one feature has on two branches to their own branch', async () => {
    const { calls } = serveBranch(null);

    await queueFeatureUpdate(BRANCH_ID, { id: FEATURE_ID, properties: { name: 'main' } }, null);
    await queueFeatureUpdate(OTHER_BRANCH_ID, { id: FEATURE_ID, properties: { name: 'draft' } }, null);
    await syncNow();

    expect(commits(calls).map((call) => [call.url, call.body])).toEqual([
      [
        `/api/v1/branches/${BRANCH_ID}/commit`,
        expect.objectContaining({ operations: [expect.objectContaining({ properties: { name: 'main' } })] }),
      ],
      [
        `/api/v1/branches/${OTHER_BRANCH_ID}/commit`,
        expect.objectContaining({ operations: [expect.objectContaining({ properties: { name: 'draft' } })] }),
      ],
    ]);
    expect(db.ops.size).toBe(0);
  });

  it('keeps an edit made while the commit was on its way, and sends it next', async () => {
    let head: Record<string, unknown> = { name: 'synced', kind: 'hut' };
    const committed: Record<string, unknown>[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method !== 'POST') {
          return {
            ok: true,
            status: 200,
            json: async () => ({ feature_id: FEATURE_ID, geometry_wkb_hex: POINT_HEX, properties: head }),
          } as Response;
        }
        const { operations } = JSON.parse(init.body as string);
        if (committed.length === 0) {
          await queueFeatureUpdate(
            BRANCH_ID,
            { id: FEATURE_ID, properties: { name: 'second', kind: 'hut' }, geometry: POINT },
            opened({ name: 'first', kind: 'hut' }),
          );
        }
        committed.push(operations[0].properties);
        head = operations[0].properties;
        return { ok: true, status: 200, statusText: 'OK' } as Response;
      }),
    );

    await queueFeatureUpdate(
      BRANCH_ID,
      { id: FEATURE_ID, properties: { name: 'first', kind: 'hut' }, geometry: POINT },
      opened({ name: 'synced', kind: 'hut' }),
    );
    // another member changed a different attribute before the first commit
    head = { name: 'synced', kind: 'shed' };
    await syncNow();
    expect(db.ops.size).toBe(1);

    await syncNow();

    expect(committed).toEqual([
      { name: 'first', kind: 'shed' },
      { name: 'second', kind: 'shed' },
    ]);
    expect(getSyncState().conflicts).toEqual([]);
    expect(db.ops.size).toBe(0);
  });

  it('discards an op queued before branch ids, which can never be sent', async () => {
    db.ops.set(OP_ID, {
      id: OP_ID,
      userId: null,
      createdAt: 1,
      type: 'update',
      resource: 'feature',
      resourceId: FEATURE_ID,
      payload: { layerId: 'viewtopia-drawn', base: null, ours: { id: FEATURE_ID, properties: {} }, properties: {} },
      attempts: 0,
    });
    const { calls } = serveBranch(null);

    await syncNow();

    expect(calls).toEqual([]);
    expect(db.ops.size).toBe(0);
  });

  it('keeps the op queued when the commit fails, and tries the rest of the queue', async () => {
    refuseCommits(500, 'commit failed');

    await queueTwoEdits();
    await syncNow();

    expect(db.ops.size).toBe(2);
    expect(db.ops.get(OP_ID)!.attempts).toBe(1);
    expect(db.ops.get(SECOND_OP_ID)!.attempts).toBe(1);
    expect(getSyncState().status).toBe('error');
  });
});

describe('a refused commit is shown once and never retried', () => {
  it('drops a 403 from the queue and reports the reason the server gave', async () => {
    const { calls } = refuseCommits(403, 'you are a reader on branch main');

    await queueEdit();
    await syncNow();

    expect(commits(calls)).toHaveLength(1);
    expect(db.ops.size).toBe(0);
    expect(shownNotifications).toHaveBeenCalledTimes(1);
    expect(shownNotifications).toHaveBeenCalledWith({
      title: 'Edit refused',
      message: 'you are a reader on branch main',
      color: 'red',
    });

    const state = getSyncState();
    expect(state.status).toBe('idle');
    expect(state.pendingCount).toBe(0);
    expect(state.lastError).toBe('you are a reader on branch main');

    // gone from the queue, so a later sync sends nothing
    await syncNow();
    expect(commits(calls)).toHaveLength(1);
  });

  it('names the missing access itself when the server sent no reason', async () => {
    refuseCommits(403, '');

    await queueEdit();
    await syncNow();

    expect(shownNotifications).toHaveBeenCalledWith({
      title: 'Edit refused',
      message: 'you do not have write access to this branch',
      color: 'red',
    });
    expect(db.ops.size).toBe(0);
    expect(getSyncState().lastError).toBe('you do not have write access to this branch');
  });

  it('keeps every edit on a 401 and sends them after the next sign in', async () => {
    vi.useFakeTimers();
    try {
      initSync();
      refuseCommits(401, '');
      await queueTwoEdits();
      await syncNow();

      expect(db.ops.size).toBe(2);
      expect(db.ops.get(OP_ID)!.attempts).toBe(0);
      expect(getSyncState().lastError).toBe('Sign in to send the edits waiting here.');
      expect(shownNotifications).not.toHaveBeenCalled();

      const { calls } = serveBranch(null);
      useAuthStore.setState({ token: 'next-token' });
      await vi.advanceTimersByTimeAsync(1_000);

      expect(commits(calls)).toHaveLength(2);
      expect(db.ops.size).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps a 503 queued and stops the sync there', async () => {
    refuseCommits(503, 'upstream unavailable');

    await queueTwoEdits();
    await syncNow();

    expect(db.ops.size).toBe(2);
    expect(db.ops.get(OP_ID)!.attempts).toBe(1);
    // the second op was never reached, the sync stopped on the unreachable server
    expect(db.ops.get(SECOND_OP_ID)!.attempts).toBe(0);
    expect(getSyncState().status).toBe('error');
    expect(shownNotifications).not.toHaveBeenCalled();
  });

  it('stops the sync when a request never got a response', async () => {
    let requests = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        requests += 1;
        // Safari's wording for a dropped request, which names neither fetch nor a status
        throw new TypeError('Load failed');
      }),
    );

    await queueTwoEdits();
    await syncNow();

    expect(requests).toBe(1);
    expect(db.ops.size).toBe(2);
    expect(db.ops.get(SECOND_OP_ID)!.attempts).toBe(0);
    expect(getSyncState().status).toBe('error');
    expect(shownNotifications).not.toHaveBeenCalled();
  });
});

describe('a both-sides edit of one property surfaces as a conflict', () => {
  it('leaves the op queued, reports the conflict and commits nothing', async () => {
    const base = opened({ name: 'synced' });
    const { calls } = serveBranch({ name: 'theirs' });

    await queueFeatureUpdate(BRANCH_ID, { id: FEATURE_ID, properties: { name: 'mine' }, geometry: POINT }, base);
    await syncNow();

    const state = getSyncState();
    expect(state.status).toBe('conflicts');
    expect(state.conflicts).toHaveLength(1);
    expect(state.conflicts[0].featureId).toBe(FEATURE_ID);
    expect(state.conflicts[0].conflictingProperties).toEqual(['name']);
    expect(state.conflicts[0].ours?.properties).toEqual({ name: 'mine' });
    expect(state.conflicts[0].theirs?.properties).toEqual({ name: 'theirs' });
    expect(commits(calls)).toEqual([]);
    expect(db.ops.size).toBe(1);
    // a conflict is not a failed attempt
    expect(db.ops.get(OP_ID)!.attempts).toBe(0);
  });

  it('commits the side the user picks and records it as the new base', async () => {
    const base = opened({ name: 'synced' });
    const { calls } = serveBranch({ name: 'theirs' });

    await queueFeatureUpdate(BRANCH_ID, { id: FEATURE_ID, properties: { name: 'mine' }, geometry: POINT }, base);
    await syncNow();

    await applyConflictResolutions([
      { operationId: OP_ID, properties: { name: 'theirs' }, geometry: POINT },
    ]);

    expect(commits(calls)).toHaveLength(1);
    expect(commits(calls)[0].body).toMatchObject({
      operations: [{ properties: { name: 'theirs' } }],
    });
    expect(db.ops.size).toBe(0);
    expect(getSyncState().conflicts).toEqual([]);
    expect(getSyncState().status).toBe('idle');
  });

  it('keeping our side commits our value', async () => {
    const base = opened({ name: 'synced' });
    const { calls } = serveBranch({ name: 'theirs' });

    await queueFeatureUpdate(BRANCH_ID, { id: FEATURE_ID, properties: { name: 'mine' }, geometry: POINT }, base);
    await syncNow();

    await applyConflictResolutions([
      { operationId: OP_ID, properties: { name: 'mine' }, geometry: POINT },
    ]);

    expect(commits(calls)[0].body).toMatchObject({
      operations: [{ properties: { name: 'mine' } }],
    });
    expect(db.ops.size).toBe(0);
  });
});

describe('a sync that a retry can fix retries with exponential backoff', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(async () => {
    await discardPending();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // vi.useFakeTimers also fakes Date.now
  function commitWith(statusOfCommit: () => number) {
    const commitTimes: number[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (!init?.method) return { ok: false, status: 404, statusText: 'Not Found' } as Response;
        commitTimes.push(Date.now());
        const status = statusOfCommit();
        return { ok: status < 300, status, text: async () => 'failed' } as unknown as Response;
      }),
    );
    return { commitTimes };
  }

  // queueing an edit starts a sync one second later
  const firstSync = () => vi.advanceTimersByTimeAsync(1_000);

  const delaysBetween = (times: number[]) => times.slice(1).map((time, index) => time - times[index]);

  it('retries a request that never got a response after 2 then 4 seconds', async () => {
    const requestTimes: number[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        requestTimes.push(Date.now());
        throw new TypeError('Load failed');
      }),
    );

    await queueEdit();
    await firstSync();
    await vi.advanceTimersByTimeAsync(2_000 + 4_000);

    expect(delaysBetween(requestTimes)).toEqual([2_000, 4_000]);
  });

  it('waits 2, 4, 8 and 16 seconds between commits, then stops after five attempts', async () => {
    // the fifth failure warns that automatic retries stop
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { commitTimes } = commitWith(() => 503);

    await queueEdit();
    await firstSync();
    await vi.advanceTimersByTimeAsync(10 * 60_000);

    expect(delaysBetween(commitTimes)).toEqual([2_000, 4_000, 8_000, 16_000]);
    expect(db.ops.size).toBe(1);
    expect(getSyncState().status).toBe('error');
  });

  it('sends a given-up op again on Sync Now', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    let commitStatus = 503;
    const { commitTimes } = commitWith(() => commitStatus);

    await queueEdit();
    await firstSync();
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(commitTimes).toHaveLength(5);

    commitStatus = 200;
    await syncNow();

    expect(commitTimes).toHaveLength(6);
    expect(db.ops.size).toBe(0);
  });

  it.each([429, 500, 502])('retries a %i', async (status) => {
    const { commitTimes } = commitWith(() => status);

    await queueEdit();
    await firstSync();
    await vi.advanceTimersByTimeAsync(2_000);

    expect(commitTimes).toHaveLength(2);
  });

  it('starts again from two seconds once a sync succeeds', async () => {
    let commitStatus = 503;
    const { commitTimes } = commitWith(() => commitStatus);

    await queueEdit();
    await firstSync();
    await vi.advanceTimersByTimeAsync(2_000);
    commitStatus = 200;
    await vi.advanceTimersByTimeAsync(4_000);
    expect(db.ops.size).toBe(0);

    commitStatus = 503;
    await queueEdit();
    await firstSync();
    await vi.advanceTimersByTimeAsync(2_000);

    expect(delaysBetween(commitTimes).slice(0, 2)).toEqual([2_000, 4_000]);
    expect(delaysBetween(commitTimes).at(-1)).toBe(2_000);
  });

  it.each([400, 404, 409, 422])('never retries a %i, which the server answers the same way again', async (status) => {
    const { commitTimes } = commitWith(() => status);

    await queueEdit();
    await firstSync();
    await vi.advanceTimersByTimeAsync(10 * 60_000);

    expect(commitTimes).toHaveLength(1);
    expect(db.ops.size).toBe(1);
  });

  it('never retries a conflict', async () => {
    const { calls } = serveBranch({ name: 'theirs' });

    await queueFeatureUpdate(BRANCH_ID, { id: FEATURE_ID, properties: { name: 'mine' }, geometry: POINT }, opened({ name: 'synced' }));
    await firstSync();
    await vi.advanceTimersByTimeAsync(10 * 60_000);

    expect(calls).toHaveLength(1);
    expect(getSyncState().status).toBe('conflicts');
  });
});

describe('edits queued by another user of this browser', () => {
  function signInAs(subject: string): void {
    useAuthStore.setState({ token: sessionToken(subject), lastUserId: subject });
  }

  afterEach(() => useAuthStore.setState({ lastUserId: null }));

  it('are neither sent nor dropped, and go out when that user is back', async () => {
    signInAs('ada');
    await queueEdit();
    signInAs('grace');
    const refused = refuseCommits(403, 'project editor required');

    await syncNow();

    expect(refused.calls).toEqual([]);
    expect(db.ops.size).toBe(1);
    expect(getSyncState().pendingCount).toBe(0);

    signInAs('ada');
    const { calls } = serveBranch(null);
    await syncNow();
    expect(commits(calls)).toHaveLength(1);
    expect(db.ops.size).toBe(0);
  });

  it('are separate from an edit of the same feature, and stay when it is discarded', async () => {
    signInAs('ada');
    await queueEdit();
    signInAs('grace');
    await queueFeatureUpdate(BRANCH_ID, { id: FEATURE_ID, properties: { name: 'hers' } }, null);
    expect(getSyncState().pendingCount).toBe(1);

    await discardPending();

    expect([...db.ops.values()].map((op) => (op.payload as { properties: unknown }).properties)).toEqual([
      { name: 'mine' },
    ]);
  });

  it('are not committed when the user changes while the branch is read', async () => {
    signInAs('ada');
    await queueEdit();
    const { calls } = serveBranch(null);
    const serve = fetch;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const response = await serve(url, init);
      signInAs('grace');
      return response;
    });

    await syncNow();

    expect(commits(calls)).toEqual([]);
    expect(db.ops.size).toBe(1);
  });
});
