import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveSocket, agoraSocketUrl, type LiveConnectionState } from '../../src/live/socket';
import type { ServerMessage } from '../../src/live/types';
import { FakeAgoraServer } from './stubs/fakeAgoraServer';

let server: FakeAgoraServer;
let states: LiveConnectionState[];
let received: ServerMessage[];
let sinceForResume: number | null;
let socket: LiveSocket;
let renewToken: () => Promise<string | null>;

function makeSocket(): LiveSocket {
  return new LiveSocket({
    documentId: 'doc-1',
    token: 'jwt-token',
    renewToken: () => renewToken(),
    sinceForResume: () => sinceForResume,
    onMessage: (message) => received.push(message),
    onStateChange: (state) => states.push(state),
  });
}

describe('live socket', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    server = new FakeAgoraServer();
    server.install();
    states = [];
    received = [];
    sinceForResume = null;
    renewToken = async () => 'jwt-token';
    socket = makeSocket();
  });

  afterEach(() => {
    socket.close();
    server.restore();
    vi.useRealTimers();
  });

  it('builds a same origin resume url that carries no credential', () => {
    expect(agoraSocketUrl('doc-1', 12)).toBe(`ws://${location.host}/agora/ws?doc=doc-1&since=12`);
  });

  it('a first connect claims no since, so the server sends the snapshot', () => {
    expect(agoraSocketUrl('doc-1', null)).toBe(`ws://${location.host}/agora/ws?doc=doc-1`);
    socket.connect();
    expect(server.connection.url).not.toContain('since');
  });

  it('offers the bearer token as the second subprotocol', () => {
    socket.connect();
    expect(server.connection.protocols).toEqual(['bearer', 'jwt-token']);
    expect(server.connection.offeredToken).toBe('jwt-token');
  });

  it('reports state transitions and hands messages to the caller', () => {
    socket.connect();
    expect(states).toEqual(['connecting']);
    server.accept();
    expect(states).toEqual(['connecting', 'open']);
    expect(received).toHaveLength(1);
    expect(received[0].type).toBe('snapshot');
  });

  it('refuses to send before the handshake completes', () => {
    socket.connect();
    expect(socket.send({ type: 'op', clientSeq: 1, key: 'meta/name', value: 'x' })).toBe(false);
    server.accept();
    expect(socket.send({ type: 'op', clientSeq: 1, key: 'meta/name', value: 'x' })).toBe(true);
  });

  it('doubles the reconnect delay while the connection keeps failing', async () => {
    socket.connect();
    for (const delay of [500, 1000, 2000, 4000]) {
      server.connection.dropConnection();
      expect(states.at(-1)).toBe('reconnecting');
      const connectionsBefore = server.connections.length;
      await vi.advanceTimersByTimeAsync(delay - 1);
      expect(server.connections).toHaveLength(connectionsBefore);
      await vi.advanceTimersByTimeAsync(1);
      expect(server.connections).toHaveLength(connectionsBefore + 1);
    }
  });

  it('caps the reconnect delay', async () => {
    socket.connect();
    for (const delay of [500, 1000, 2000, 4000, 8000, 15000, 15000]) {
      server.connection.dropConnection();
      await vi.advanceTimersByTimeAsync(delay);
    }
    const attempts = server.connections.length;
    server.connection.dropConnection();
    await vi.advanceTimersByTimeAsync(14999);
    expect(server.connections).toHaveLength(attempts);
    await vi.advanceTimersByTimeAsync(1);
    expect(server.connections).toHaveLength(attempts + 1);
  });

  it('resets the backoff after a successful handshake', async () => {
    socket.connect();
    server.connection.dropConnection();
    await vi.advanceTimersByTimeAsync(500);
    server.connection.dropConnection();
    await vi.advanceTimersByTimeAsync(1000);
    server.accept();

    server.connection.dropConnection();
    const attempts = server.connections.length;
    await vi.advanceTimersByTimeAsync(499);
    expect(server.connections).toHaveLength(attempts);
    await vi.advanceTimersByTimeAsync(1);
    expect(server.connections).toHaveLength(attempts + 1);
  });

  it('resumes from the caller sequence on reconnect', async () => {
    socket.connect();
    server.accept();
    sinceForResume = 9;
    server.connection.dropConnection();
    await vi.advanceTimersByTimeAsync(500);
    expect(server.connection.sinceParameter).toBe(9);
  });

  it('reconnects with a renewed token', async () => {
    socket.connect();
    server.accept();
    renewToken = async () => 'renewed-token';
    server.connection.dropConnection();
    await vi.advanceTimersByTimeAsync(500);
    expect(server.connection.offeredToken).toBe('renewed-token');
  });

  it('waits for a token, and connects once there is one', async () => {
    socket.connect();
    server.accept();
    const attempts = server.connections.length;
    renewToken = async () => null;
    server.connection.dropConnection();
    await vi.advanceTimersByTimeAsync(500);
    renewToken = async () => {
      throw new Error('agora is down');
    };
    await vi.advanceTimersByTimeAsync(1000);
    expect(server.connections).toHaveLength(attempts);
    expect(states.at(-1)).toBe('reconnecting');

    renewToken = async () => 'signed-in-again';
    await vi.advanceTimersByTimeAsync(2000);
    expect(server.connection.offeredToken).toBe('signed-in-again');
  });

  it('opens nothing when closed while the token is being renewed', async () => {
    socket.connect();
    server.accept();
    let answer: (token: string) => void = () => {};
    renewToken = () => new Promise((resolve) => {
      answer = resolve;
    });
    server.connection.dropConnection();
    await vi.advanceTimersByTimeAsync(500);
    const attempts = server.connections.length;
    socket.close();
    answer('late-token');
    await vi.advanceTimersByTimeAsync(60000);
    expect(server.connections).toHaveLength(attempts);
  });

  it('stops reconnecting once closed by the caller', async () => {
    socket.connect();
    server.accept();
    socket.close();
    expect(states.at(-1)).toBe('closed');
    const attempts = server.connections.length;
    await vi.advanceTimersByTimeAsync(60000);
    expect(server.connections).toHaveLength(attempts);
  });
});
