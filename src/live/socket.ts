import { BEARER_SUBPROTOCOL } from '../lib/apiAuth';
import type { ClientMessage, ServerMessage } from './types';

const RECONNECT_BASE_MS = 500;
const RECONNECT_MAX_MS = 15000;

export type LiveConnectionState = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed';

export interface LiveSocketOptions {
  documentId: string;
  token: string;
  /** The token for a reconnect, or null while there is none, as after a session expired. */
  renewToken: () => Promise<string | null>;
  /**
   * Highest applied sequence, so a reconnect resumes instead of resyncing, or
   * null before the first snapshot has arrived. `since` claims "I hold the
   * state through this seq", and a fresh client holds nothing: sending
   * since=0 to a fresh document (seq 0) reads as already current, so the
   * server would skip the snapshot and the client would never learn the
   * document state or its own actor and role.
   */
  sinceForResume: () => number | null;
  onMessage: (message: ServerMessage) => void;
  onStateChange: (state: LiveConnectionState) => void;
}

export function agoraSocketUrl(documentId: string, since: number | null): string {
  const protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const query = new URLSearchParams({ doc: documentId });
  if (since !== null) query.set('since', String(since));
  return `${protocol}//${location.host}/agora/ws?${query.toString()}`;
}

export class LiveSocket {
  private socket: WebSocket | null = null;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private closedByCaller = false;

  constructor(private readonly options: LiveSocketOptions) {}

  connect(): void {
    this.open(this.options.token);
  }

  private open(token: string): void {
    this.closedByCaller = false;
    this.options.onStateChange(this.reconnectAttempt === 0 ? 'connecting' : 'reconnecting');
    const socket = new WebSocket(
      agoraSocketUrl(this.options.documentId, this.options.sinceForResume()),
      [BEARER_SUBPROTOCOL, token],
    );
    this.socket = socket;

    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.reconnectAttempt = 0;
      this.options.onStateChange('open');
    };
    socket.onmessage = (event: MessageEvent) => {
      if (this.socket !== socket) return;
      this.options.onMessage(JSON.parse(String(event.data)) as ServerMessage);
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      if (this.closedByCaller) {
        this.options.onStateChange('closed');
        return;
      }
      this.scheduleReconnect();
    };
  }

  send(message: ClientMessage): boolean {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }

  close(): void {
    this.closedByCaller = true;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const socket = this.socket;
    this.socket = null;
    this.reconnectAttempt = 0;
    socket?.close();
    this.options.onStateChange('closed');
  }

  private scheduleReconnect(): void {
    this.options.onStateChange('reconnecting');
    const delay = Math.min(RECONNECT_BASE_MS * 2 ** this.reconnectAttempt, RECONNECT_MAX_MS);
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.reconnect();
    }, delay);
  }

  private async reconnect(): Promise<void> {
    const token = await this.options.renewToken().catch((failure: unknown) => {
      console.warn('could not renew the live map token', failure);
      return null;
    });
    if (this.closedByCaller) return;
    if (token === null) this.scheduleReconnect();
    else this.open(token);
  }
}
