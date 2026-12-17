import { notifications } from '@mantine/notifications';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLiveStore } from '../../src/live/liveStore';
import {
  emptyLiveDocument,
  type LiveComment,
  type LiveLayerEntry,
  type LiveRole,
} from '../../src/live/types';
import { FakeAgoraServer } from './stubs/fakeAgoraServer';

const DOCUMENT_ID = 'doc-1';
const TOKEN = 'jwt-token';

function layerEntry(overrides: Partial<LiveLayerEntry> = {}): LiveLayerEntry {
  return {
    layerId: 'layer-a',
    name: 'Terrain',
    type: 'raster',
    visible: true,
    opacity: 1,
    order: 'V',
    ...overrides,
  };
}

// from agora's limits.rs
const AGORA_MESSAGES_PER_SECOND = 60;
const AGORA_OPERATION_VALUE_BYTES = 64 * 1024;
const AGORA_FRAME_BYTES = 128 * 1024;

function commentThread(size: number): Record<string, LiveComment> {
  return Object.fromEntries(
    Array.from({ length: size }, (_, index) => [
      `comment-${index}`,
      { id: `comment-${index}`, actor: 'ada', authorName: 'Ada', text: 'hi', createdAt: index },
    ]),
  );
}

function operationsSent(): number {
  return server.connection.editsSent.reduce(
    (total, frame) => total + (frame.type === 'op' ? 1 : frame.ops.length),
    0,
  );
}

let server: FakeAgoraServer;

function connectAndAccept(role: LiveRole = 'edit') {
  useLiveStore.getState().connect({ documentId: DOCUMENT_ID, token: TOKEN, role });
  return server.accept({ role });
}

describe('live store', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    server = new FakeAgoraServer();
    server.install();
  });

  afterEach(() => {
    useLiveStore.getState().disconnect();
    server.restore();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('connects with the document on the url, the token as a subprotocol, no since', () => {
    connectAndAccept();
    expect(server.connection.documentParameter).toBe(DOCUMENT_ID);
    expect(server.connection.url).not.toContain('since');
    expect(server.connection.url).not.toContain(TOKEN);
    expect(server.connection.offeredToken).toBe(TOKEN);
    expect(useLiveStore.getState().connection).toBe('open');
  });

  it('applies the join snapshot', () => {
    server.document = {
      ...emptyLiveDocument('atlas'),
      layers: { 'layer-a': layerEntry() },
    };
    server.seq = 7;
    connectAndAccept();
    const state = useLiveStore.getState();
    expect(state.document.meta.name).toBe('atlas');
    expect(state.document.layers['layer-a'].name).toBe('Terrain');
    expect(state.seq).toBe(7);
  });

  it('applies a peer edit that arrives after the snapshot', () => {
    connectAndAccept();
    server.applyFromPeer('ada', 'layers/layer-a', layerEntry({ opacity: 0.25 }));
    const state = useLiveStore.getState();
    expect(state.document.layers['layer-a'].opacity).toBe(0.25);
    expect(state.seq).toBe(1);
  });

  it('deletes a key when a peer sends a null value', () => {
    server.document = { ...emptyLiveDocument(), layers: { 'layer-a': layerEntry() } };
    connectAndAccept();
    server.applyFromPeer('ada', 'layers/layer-a', null);
    expect(useLiveStore.getState().document.layers['layer-a']).toBeUndefined();
  });

  it('applies a local operation at once and drops the pending entry on ack', () => {
    server.autoAck = false;
    connectAndAccept();
    useLiveStore.getState().sendOperation('layers/layer-a', layerEntry());
    let state = useLiveStore.getState();
    expect(state.document.layers['layer-a'].name).toBe('Terrain');
    expect(Object.keys(state.pending)).toEqual(['1']);
    expect(server.connection.operationsSent).toEqual([
      { type: 'op', clientSeq: 1, key: 'layers/layer-a', value: layerEntry() },
    ]);

    server.ackPending(server.connection, 1);
    state = useLiveStore.getState();
    expect(state.pending).toEqual({});
    expect(state.document.layers['layer-a'].name).toBe('Terrain');
    expect(state.seq).toBe(1);
  });

  it('sends several operations as one batch and settles them on one ack', () => {
    server.autoAck = false;
    connectAndAccept();
    useLiveStore.getState().sendOperations([
      { key: 'layers/layer-a', value: layerEntry() },
      { key: 'layers/layer-b', value: layerEntry({ layerId: 'layer-b', order: 'W' }) },
      { key: 'layers/layer-c', value: null },
    ]);

    let state = useLiveStore.getState();
    expect(state.document.layers['layer-a'].name).toBe('Terrain');
    expect(state.document.layers['layer-b'].order).toBe('W');
    expect(Object.keys(state.pending)).toEqual(['1']);
    expect(server.connection.operationsSent).toHaveLength(0);
    expect(server.connection.batchesSent).toEqual([
      {
        type: 'batch',
        clientSeq: 1,
        ops: [
          { key: 'layers/layer-a', value: layerEntry() },
          { key: 'layers/layer-b', value: layerEntry({ layerId: 'layer-b', order: 'W' }) },
          { key: 'layers/layer-c', value: null },
        ],
      },
    ]);

    server.ackPending(server.connection, 1);
    state = useLiveStore.getState();
    expect(state.pending).toEqual({});
    expect(state.seq).toBe(3);
    expect(Object.keys(state.document.layers).sort()).toEqual(['layer-a', 'layer-b']);
  });

  it('applies a peer batch in order and takes the last seq in it', () => {
    connectAndAccept();
    server.applyBatchFromPeer('ada', [
      { key: 'layers/layer-a', value: layerEntry({ opacity: 0.1 }) },
      { key: 'layers/layer-b', value: layerEntry({ layerId: 'layer-b', order: 'W' }) },
      { key: 'layers/layer-a', value: layerEntry({ opacity: 0.9 }) },
    ]);
    const state = useLiveStore.getState();
    expect(state.document.layers['layer-a'].opacity).toBe(0.9);
    expect(state.document.layers['layer-b'].order).toBe('W');
    expect(state.seq).toBe(3);
  });

  it('restates a whole pending batch on top of a snapshot and on its ack', () => {
    server.autoAck = false;
    connectAndAccept();
    useLiveStore.getState().sendOperations([
      { key: 'layers/layer-a', value: layerEntry({ opacity: 1 }) },
      { key: 'layers/layer-b', value: layerEntry({ layerId: 'layer-b', order: 'W' }) },
    ]);

    server.document = {
      ...emptyLiveDocument('theirs'),
      layers: { 'layer-a': layerEntry({ opacity: 0.3 }) },
    };
    server.seq = 9;
    server.connection.deliver({ type: 'snapshot', seq: server.seq, state: server.document });

    let state = useLiveStore.getState();
    expect(state.document.meta.name).toBe('theirs');
    expect(state.document.layers['layer-a'].opacity).toBe(1);
    expect(state.document.layers['layer-b'].order).toBe('W');

    server.applyFromPeer('ada', 'layers/layer-b', layerEntry({ layerId: 'layer-b', order: 'Z' }));
    expect(useLiveStore.getState().document.layers['layer-b'].order).toBe('Z');

    server.ackPending(server.connection, 1);
    state = useLiveStore.getState();
    expect(state.pending).toEqual({});
    expect(state.document.layers['layer-b'].order).toBe('W');
  });

  it('resends an unacked batch as a batch after a reconnect', async () => {
    server.autoAck = false;
    connectAndAccept();
    const operations = [
      { key: 'layers/layer-a', value: layerEntry() },
      { key: 'layers/layer-b', value: layerEntry({ layerId: 'layer-b', order: 'W' }) },
    ];
    useLiveStore.getState().sendOperations(operations);
    useLiveStore.getState().sendOperation('layers/layer-c', null);

    server.connection.dropConnection();
    await vi.advanceTimersByTimeAsync(500);
    server.accept({ replay: true });

    expect(server.connections[1].sentMessages).toEqual([
      { type: 'batch', clientSeq: 1, ops: operations },
      { type: 'op', clientSeq: 2, key: 'layers/layer-c', value: null },
    ]);
  });

  it('lets a peer edit overwrite a pending local edit until the ack restates it', () => {
    server.autoAck = false;
    connectAndAccept();
    useLiveStore.getState().sendOperation('layers/layer-a', layerEntry({ opacity: 1 }));
    server.applyFromPeer('ada', 'layers/layer-a', layerEntry({ opacity: 0.4 }));
    expect(useLiveStore.getState().document.layers['layer-a'].opacity).toBe(0.4);

    server.ackPending(server.connection, 1);
    expect(useLiveStore.getState().document.layers['layer-a'].opacity).toBe(1);
    expect(useLiveStore.getState().pending).toEqual({});
  });

  it('keeps the last writer by arrival order for two peer edits on one key', () => {
    connectAndAccept();
    server.applyFromPeer('ada', 'layers/layer-a', layerEntry({ opacity: 0.2 }));
    server.applyFromPeer('grace', 'layers/layer-a', layerEntry({ opacity: 0.8 }));
    expect(useLiveStore.getState().document.layers['layer-a'].opacity).toBe(0.8);
    expect(useLiveStore.getState().seq).toBe(2);
  });

  it('resumes from the last applied sequence and applies the replay', async () => {
    connectAndAccept();
    server.applyFromPeer('ada', 'layers/layer-a', layerEntry());
    expect(useLiveStore.getState().seq).toBe(1);

    server.connection.dropConnection();
    expect(useLiveStore.getState().connection).toBe('reconnecting');
    await vi.advanceTimersByTimeAsync(500);
    expect(server.connections).toHaveLength(2);
    expect(server.connection.sinceParameter).toBe(1);

    server.applyFromPeer('ada', 'bookmarks/home', {
      id: 'home',
      name: 'Home',
      lat: 1,
      lng: 2,
      zoom: 4,
      createdAt: 0,
    });
    server.accept({ replay: true });
    const state = useLiveStore.getState();
    expect(state.connection).toBe('open');
    expect(state.document.layers['layer-a'].name).toBe('Terrain');
    expect(state.document.bookmarks.home.name).toBe('Home');
    expect(state.seq).toBe(2);
  });

  it('replays a batch as the one frame it was applied in', async () => {
    connectAndAccept();
    server.applyFromPeer('ada', 'layers/layer-a', layerEntry());
    server.connection.dropConnection();
    await vi.advanceTimersByTimeAsync(500);
    server.applyBatchFromPeer('ada', [
      { key: 'layers/layer-b', value: layerEntry({ layerId: 'layer-b', order: 'W' }) },
      { key: 'layers/layer-c', value: layerEntry({ layerId: 'layer-c', order: 'X' }) },
    ]);
    server.accept({ replay: true });

    expect(server.log.map((frame) => frame.type)).toEqual(['op', 'batch']);
    const state = useLiveStore.getState();
    expect(Object.keys(state.document.layers).sort()).toEqual([
      'layer-a',
      'layer-b',
      'layer-c',
    ]);
    expect(state.seq).toBe(3);
  });

  it('falls back to the snapshot when the server cannot replay', async () => {
    connectAndAccept();
    server.connection.dropConnection();
    server.document = {
      ...emptyLiveDocument('rebuilt'),
      annotations: {
        'note-1': { id: 'note-1', label: 'here', color: '#fff', lat: 1, lng: 2, createdAt: 3 },
      },
    };
    server.seq = 42;
    await vi.advanceTimersByTimeAsync(500);
    server.accept();
    const state = useLiveStore.getState();
    expect(state.document.meta.name).toBe('rebuilt');
    expect(state.document.annotations['note-1'].label).toBe('here');
    expect(state.seq).toBe(42);
  });

  it('resends unacked operations after a reconnect', async () => {
    server.autoAck = false;
    connectAndAccept();
    useLiveStore.getState().sendOperation('layers/layer-a', layerEntry());
    server.connection.dropConnection();
    await vi.advanceTimersByTimeAsync(500);
    server.accept({ replay: true });
    expect(server.connections[1].operationsSent).toEqual([
      { type: 'op', clientSeq: 1, key: 'layers/layer-a', value: layerEntry() },
    ]);
  });

  it('throttles presence to one trailing message per interval', async () => {
    connectAndAccept();
    const { sendPresence } = useLiveStore.getState();
    sendPresence({ cursor: [1, 1], selection: [], viewport: null });
    sendPresence({ cursor: [2, 2], selection: [], viewport: null });
    sendPresence({ cursor: [3, 3], selection: ['layers/layer-a'], viewport: null });
    expect(server.connection.presenceSent).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(100);
    expect(server.connection.presenceSent).toEqual([
      { type: 'presence', cursor: [3, 3], selection: ['layers/layer-a'], viewport: null },
    ]);

    sendPresence({ cursor: [4, 4], selection: [], viewport: null });
    await vi.advanceTimersByTimeAsync(99);
    expect(server.connection.presenceSent).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(server.connection.presenceSent).toHaveLength(2);
  });

  it('drops presence queued before a reconnect instead of buffering it', async () => {
    connectAndAccept();
    useLiveStore.getState().sendPresence({ cursor: [5, 5], selection: [], viewport: null });
    server.connection.dropConnection();
    await vi.advanceTimersByTimeAsync(500);
    server.accept({ replay: true });
    await vi.advanceTimersByTimeAsync(200);
    expect(server.connections[0].presenceSent).toHaveLength(0);
    expect(server.connections[1].presenceSent).toHaveLength(0);
  });

  it('sends nothing with the view role', () => {
    connectAndAccept('view');
    useLiveStore.getState().sendOperation('layers/layer-a', layerEntry());
    expect(server.connection.operationsSent).toHaveLength(0);
    expect(useLiveStore.getState().document.layers['layer-a']).toBeUndefined();
  });

  it('tracks peers and prunes presence for peers that left', () => {
    connectAndAccept();
    server.sendPeers([
      { actor: 'ada', name: 'Ada', role: 'edit' },
      { actor: 'grace', name: 'Grace', role: 'view' },
    ]);
    server.connection.deliver({
      type: 'presence',
      actor: 'ada',
      cursor: [10, 20],
      selection: [],
      viewport: null,
    });
    server.connection.deliver({
      type: 'presence',
      actor: 'grace',
      cursor: [30, 40],
      selection: [],
      viewport: null,
    });
    expect(Object.keys(useLiveStore.getState().presence).sort()).toEqual(['ada', 'grace']);

    server.sendPeers([{ actor: 'ada', name: 'Ada', role: 'edit' }]);
    const state = useLiveStore.getState();
    expect(state.peers).toEqual([{ actor: 'ada', name: 'Ada', role: 'edit' }]);
    expect(Object.keys(state.presence)).toEqual(['ada']);
    expect(state.presence.ada.cursor).toEqual([10, 20]);
  });

  it('records a server error reason', () => {
    connectAndAccept();
    server.connection.deliver({ type: 'error', reason: 'read only link' });
    expect(useLiveStore.getState().error).toBe('read only link');
  });

  it('takes back an edit agora refused and never sends it again', async () => {
    const shown = vi.spyOn(notifications, 'show').mockImplementation(() => '');
    server.document = {
      ...emptyLiveDocument('shared map'),
      layers: { 'layer-a': layerEntry({ opacity: 1 }) },
    };
    connectAndAccept();
    useLiveStore.getState().sendOperation('meta/name', 'renamed');
    server.autoAck = false;
    useLiveStore.getState().sendOperations([
      { key: 'layers/layer-a', value: layerEntry({ opacity: 0.2 }) },
      { key: 'bookmarks/home', value: { id: 'home', name: 'Home' } },
    ]);
    server.connection.deliver({
      type: 'error',
      clientSeq: 2,
      reason: 'document state limit reached',
    });

    const state = useLiveStore.getState();
    expect(state.pending).toEqual({});
    expect(state.document.layers['layer-a'].opacity).toBe(1);
    expect(state.document.bookmarks.home).toBeUndefined();
    expect(shown).toHaveBeenCalledTimes(1);
    expect(shown.mock.calls[0][0].message).toContain('document state limit reached');

    state.undo();
    expect(useLiveStore.getState().document.meta.name).toBe('shared map');
    server.ackPending(server.connection, 3);

    server.connection.dropConnection();
    await vi.advanceTimersByTimeAsync(500);
    server.accept({ replay: true });
    expect(server.connection.editsSent).toEqual([]);
  });

  it('keeps a later edit of the same key, and what a peer wrote, when one is refused', () => {
    vi.spyOn(notifications, 'show').mockImplementation(() => '');
    server.autoAck = false;
    connectAndAccept();
    const { sendOperation } = useLiveStore.getState();
    sendOperation('layers/layer-a', layerEntry({ opacity: 0.1 }));
    sendOperation('layers/layer-b', layerEntry({ layerId: 'layer-b', opacity: 0.1 }));
    sendOperation('layers/layer-a', layerEntry({ opacity: 0.2 }));
    server.applyFromPeer('ada', 'layers/layer-b', layerEntry({ layerId: 'layer-b', opacity: 0.7 }));

    server.connection.deliver({ type: 'error', clientSeq: 1, reason: 'database error' });
    server.connection.deliver({ type: 'error', clientSeq: 2, reason: 'database error' });

    const state = useLiveStore.getState();
    expect(state.document.layers['layer-a'].opacity).toBe(0.2);
    expect(state.document.layers['layer-b'].opacity).toBe(0.7);
    expect(Object.keys(state.pending)).toEqual(['3']);
  });

  it('deletes a thread of 100 comments without passing the rate limit, as one undo', async () => {
    server.document = { ...emptyLiveDocument(), comments: commentThread(100) };
    connectAndAccept();
    const ids = Object.keys(server.document.comments).sort();
    useLiveStore
      .getState()
      .sendOperations(ids.map((id) => ({ key: `comments/${id}`, value: null })));
    expect(useLiveStore.getState().document.comments).toEqual({});

    const tick = 100;
    const sentByTick = [operationsSent()];
    while (operationsSent() < ids.length && sentByTick.length < 100) {
      await vi.advanceTimersByTimeAsync(tick);
      sentByTick.push(operationsSent());
    }
    expect(server.document.comments).toEqual({});
    expect(useLiveStore.getState().pending).toEqual({});
    const ticksPerSecond = 1000 / tick;
    sentByTick.forEach((sent, index) => {
      const aSecondBefore = index < ticksPerSecond ? 0 : sentByTick[index - ticksPerSecond];
      expect(sent - aSecondBefore).toBeLessThanOrEqual(AGORA_MESSAGES_PER_SECOND);
    });

    expect(useLiveStore.getState().undoSteps).toHaveLength(1);
    useLiveStore.getState().undo();
    await vi.advanceTimersByTimeAsync(10000);
    expect(Object.keys(server.document.comments).sort()).toEqual(ids);
  });

  it('splits a batch that is larger than a frame agora accepts', async () => {
    connectAndAccept();
    const label = 'é'.repeat(25 * 1024);
    const ids = ['a', 'b', 'c', 'd', 'e'];
    useLiveStore
      .getState()
      .sendOperations(ids.map((id) => ({ key: `annotations/${id}`, value: { id, label } })));
    await vi.advanceTimersByTimeAsync(5000);

    expect(Object.keys(server.document.annotations).sort()).toEqual(ids);
    for (const frame of server.connection.editsSent) {
      const bytes = new TextEncoder().encode(JSON.stringify(frame)).length;
      expect(bytes).toBeLessThanOrEqual(AGORA_FRAME_BYTES);
    }
  });

  it('never sends a value over the operation limit, and says so', () => {
    const shown = vi.spyOn(notifications, 'show').mockImplementation(() => '');
    connectAndAccept();
    // json adds two quotes around the text
    const largest = 'x'.repeat(AGORA_OPERATION_VALUE_BYTES - 2);
    useLiveStore.getState().sendOperations([
      { key: 'annotations/too-large', value: `${largest}x` },
      { key: 'annotations/largest', value: largest },
    ]);

    expect(server.connection.operationsSent.map((operation) => operation.key)).toEqual([
      'annotations/largest',
    ]);
    expect(server.connection.batchesSent).toEqual([]);
    const state = useLiveStore.getState();
    expect(Object.keys(state.document.annotations)).toEqual(['largest']);
    expect(state.pending).toEqual({});
    expect(shown).toHaveBeenCalledTimes(1);
  });

  it('keeps sending when the answer to a full batch was lost', async () => {
    server.autoAck = false;
    connectAndAccept();
    const { sendOperations, sendOperation } = useLiveStore.getState();
    sendOperations(
      Array.from({ length: 45 }, (_, index) => ({
        key: `layers/layer-${index}`,
        value: layerEntry({ layerId: `layer-${index}` }),
      })),
    );
    sendOperation('meta/name', 'renamed');
    expect(server.connection.operationsSent).toEqual([]);
    await vi.advanceTimersByTimeAsync(5000);

    expect(server.connection.operationsSent).toEqual([
      { type: 'op', clientSeq: 2, key: 'meta/name', value: 'renamed' },
    ]);
  });

  it('clears the document on disconnect', () => {
    connectAndAccept();
    server.applyFromPeer('ada', 'layers/layer-a', layerEntry());
    useLiveStore.getState().disconnect();
    const state = useLiveStore.getState();
    expect(state.documentId).toBeNull();
    expect(state.document).toEqual(emptyLiveDocument());
    expect(state.connection).toBe('idle');
  });
});
