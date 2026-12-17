import type { LiveOperation } from './types';

// agora refuses an operation with a value over 64 KiB of json
export const MAXIMUM_OPERATION_VALUE_BYTES = 64 * 1024;

// agora closes the connection on a frame over 128 KiB, and a batch adds a wrapper around its operations
const MAXIMUM_FRAME_OPERATION_BYTES = 120 * 1024;

// agora takes 60 messages a second, one per operation, and presence uses up to 10 of them
export const MAXIMUM_EDITS_PER_SECOND = 45;

// timers can fire a few milliseconds early, so this is longer than the second agora counts over
const ANSWERED_EDIT_COUNTS_MS = 1100;

// agora drops an answer when its queue for a client is full
const UNANSWERED_EDIT_COUNTS_MS = 3000;

export function encodedBytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

export function splitIntoFrames(operations: LiveOperation[]): LiveOperation[][] {
  const frames: LiveOperation[][] = [];
  let frameBytes = 0;
  for (const operation of operations) {
    const operationBytes = encodedBytes(operation);
    const frame = frames.at(-1);
    if (
      frame &&
      frame.length < MAXIMUM_EDITS_PER_SECOND &&
      frameBytes + operationBytes <= MAXIMUM_FRAME_OPERATION_BYTES
    ) {
      frame.push(operation);
      frameBytes += operationBytes;
    } else {
      frames.push([operation]);
      frameBytes = operationBytes;
    }
  }
  return frames;
}

interface SentFrame {
  edits: number;
  expiry: ReturnType<typeof setTimeout>;
}

export class EditRateLimit {
  private readonly counted = new Map<number, SentFrame>();

  constructor(private readonly onRoom: () => void) {}

  hasRoomFor(edits: number): boolean {
    let used = 0;
    for (const frame of this.counted.values()) used += frame.edits;
    return used + edits <= MAXIMUM_EDITS_PER_SECOND;
  }

  sent(clientSeq: number, edits: number): void {
    const expiry = this.expireAfter(clientSeq, UNANSWERED_EDIT_COUNTS_MS);
    this.counted.set(clientSeq, { edits, expiry });
  }

  answered(clientSeq: number): void {
    const frame = this.counted.get(clientSeq);
    if (!frame) return;
    clearTimeout(frame.expiry);
    frame.expiry = this.expireAfter(clientSeq, ANSWERED_EDIT_COUNTS_MS);
  }

  clear(): void {
    for (const frame of this.counted.values()) clearTimeout(frame.expiry);
    this.counted.clear();
  }

  private expireAfter(clientSeq: number, delay: number): ReturnType<typeof setTimeout> {
    return setTimeout(() => {
      this.counted.delete(clientSeq);
      this.onRoom();
    }, delay);
  }
}
