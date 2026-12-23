/**
 * Sync Engine — push queued feature edits to ptolemy when online.
 *
 * An edit lands in IndexedDB first and queues a PendingOperation. When online,
 * queued ops go out in FIFO order: read the branch head, three-way merge it
 * against the edit's base, then commit. A property both sides changed stops the
 * op and asks the user which side wins.
 */

import { notifications } from '@mantine/notifications';
import { useAuthStore } from '../features/auth/store';
import { randomUuid } from '../lib/randomUuid';
import { hasIndexedDb, pendingOps, type PendingOperation } from './db';
import { isUnreachableStatus } from './backends';
import { isOnline } from './network';
import { commitFeatureUpdate, fetchBranchFeature } from '../lib/branchFeatures';
import { PtolemyRequestError } from '../projects/api';
import {
  threeWayMerge,
  type ConflictResolution,
  type MergeConflict,
  type QueuedConflict,
  type FeatureVersion,
} from './conflicts';

type SyncStatus = 'idle' | 'syncing' | 'error' | 'conflicts';

interface SyncState {
  status: SyncStatus;
  pendingCount: number;
  lastSyncAt: number | null;
  lastError: string | null;
  /** Unresolved conflicts from last sync attempt */
  conflicts: QueuedConflict[];
}

type SyncListener = (state: SyncState) => void;

const listeners = new Set<SyncListener>();
let syncState: SyncState = {
  status: 'idle',
  pendingCount: 0,
  lastSyncAt: null,
  lastError: null,
  conflicts: [],
};
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let runningSync: Promise<void> | null = null;
let syncAgain = false;

function notify() {
  for (const fn of listeners) fn(syncState);
}

function setState(partial: Partial<SyncState>) {
  syncState = { ...syncState, ...partial };
  notify();
}

/** Subscribe to sync state changes */
export function onSyncStateChange(fn: SyncListener): () => void {
  listeners.add(fn);
  fn(syncState); // Immediately emit current state
  return () => listeners.delete(fn);
}

type CommitListener = (branchId: string, committed: FeatureVersion) => void;

const commitListeners = new Set<CommitListener>();
const newestRevisions = new Map<string, string>();

export function onFeatureCommitted(fn: CommitListener): () => void {
  commitListeners.add(fn);
  return () => commitListeners.delete(fn);
}

function newRevision(operationId: string): string {
  const revision = randomUuid();
  newestRevisions.set(operationId, revision);
  return revision;
}

function announceCommitted(sent: PendingOperation): void {
  const newest = newestRevisions.get(sent.id);
  const editedDuringCommit = newest !== undefined && newest !== sent.revision;
  if (editedDuringCommit) return;
  newestRevisions.delete(sent.id);
  const { branchId, ours } = sent.payload as FeatureUpdatePayload;
  for (const fn of commitListeners) fn(branchId, ours);
}

/** Get current sync state */
export function getSyncState(): SyncState {
  return syncState;
}

function isQueuedByLastUser(op: PendingOperation): boolean {
  return op.userId === null || op.userId === useAuthStore.getState().lastUserId;
}

async function operationsOfLastUser(): Promise<PendingOperation[]> {
  return (await pendingOps.getAll()).filter(isQueuedByLastUser);
}

async function syncIfQueued(): Promise<void> {
  const pendingCount = (await operationsOfLastUser()).length;
  setState({ pendingCount });
  if (pendingCount > 0 && isOnline()) scheduleSyncSoon();
}

/** Payload of a queued feature update, shaped for the three-way merge on sync. */
interface FeatureUpdatePayload {
  /** The ptolemy branch the edit commits to */
  branchId: string;
  /** What the branch held when the feature was opened, the merge's ancestor */
  base: FeatureVersion | null;
  /** State this browser edited to */
  ours: FeatureVersion;
  properties: Record<string, unknown>;
  geometry?: GeoJSON.Geometry;
}

function featureUpdateOpId(userId: string | null, branchId: string, featureId: string): string {
  return `feature-update-${userId}-${branchId}-${featureId}`;
}

/** The payload of a syncable op, or null for one this build cannot send. */
function featureUpdate(op: PendingOperation): FeatureUpdatePayload | null {
  if (op.type !== 'update' || op.resource !== 'feature') return null;
  if (typeof op.payload !== 'object' || op.payload === null) return null;
  const payload = op.payload as Partial<FeatureUpdatePayload>;
  if (!payload.ours || !payload.branchId) return null;
  return payload as FeatureUpdatePayload;
}

/**
 * Queue a feature edit for sync. `base` is what the branch held when the editor
 * opened the feature, the merge's common ancestor. Repeat edits to one feature on
 * one branch share an op id and collapse into a single update keeping the first base.
 */
export async function queueFeatureUpdate(
  branchId: string,
  ours: FeatureVersion,
  base: FeatureVersion | null,
): Promise<void> {
  if (!hasIndexedDb()) return;

  const userId = useAuthStore.getState().lastUserId;
  const id = featureUpdateOpId(userId, branchId, ours.id);
  const revision = newRevision(id);
  await pendingOps.change(id, (queued) => ({
    id,
    userId,
    createdAt: queued?.createdAt ?? Date.now(),
    type: 'update',
    resource: 'feature',
    resourceId: ours.id,
    payload: {
      branchId,
      base: queued ? (queued.payload as FeatureUpdatePayload).base : base,
      ours,
      properties: ours.properties,
      geometry: ours.geometry,
    } satisfies FeatureUpdatePayload,
    attempts: 0,
    revision,
  }));
  await syncIfQueued();
}

/**
 * Replace queued feature updates with the versions the user picked, then sync.
 * The server version becomes the new base so the retry merges cleanly.
 */
export async function applyConflictResolutions(
  resolutions: ConflictResolution[],
): Promise<void> {
  for (const resolution of resolutions) {
    const conflict = syncState.conflicts.find((c) => c.operationId === resolution.operationId);
    const revision = newRevision(resolution.operationId);
    await pendingOps.change(resolution.operationId, (op) => {
      if (!op) return null;
      const payload = op.payload as FeatureUpdatePayload;
      return {
        ...op,
        attempts: 0,
        lastError: undefined,
        revision,
        payload: {
          ...payload,
          base: conflict?.theirs ?? payload.base,
          ours: {
            ...payload.ours,
            properties: resolution.properties,
            geometry: resolution.geometry,
          },
          properties: resolution.properties,
          geometry: resolution.geometry,
        } satisfies FeatureUpdatePayload,
      };
    });
  }

  setState({ conflicts: [], status: 'idle' });
  await syncNow();
}

/** Schedule a sync attempt soon (debounced) */
function scheduleSyncSoon() {
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => syncNow(), 1000);
}

const RETRY_BASE_DELAY_MS = 2000;
// after this many failures an op waits for a reconnect, a new edit or Sync Now
const MAX_SYNC_ATTEMPTS = 5;
let retriesSinceSuccess = 0;

function scheduleRetry() {
  const delay = RETRY_BASE_DELAY_MS * 2 ** retriesSinceSuccess;
  retriesSinceSuccess += 1;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => syncNow(), delay);
}

async function removeCommitted(sent: PendingOperation): Promise<void> {
  const sentEdit = (sent.payload as FeatureUpdatePayload).ours;
  await pendingOps.change(sent.id, (queued) => {
    const queuedAgainDuringCommit = queued && queued.revision !== sent.revision;
    if (!queuedAgainDuringCommit) return null;
    return {
      ...queued,
      payload: { ...(queued.payload as FeatureUpdatePayload), base: sentEdit },
    };
  });
}

export function syncNow(): Promise<void> {
  syncAgain = true;
  runningSync ??= syncUntilSettled().finally(() => {
    runningSync = null;
  });
  return runningSync;
}

async function syncUntilSettled(): Promise<void> {
  while (syncAgain) {
    syncAgain = false;
    await syncQueue();
  }
}

async function syncQueue(): Promise<void> {
  if (!isOnline()) {
    setState({ status: 'idle', lastError: 'Offline — will sync when connected' });
    return;
  }

  setState({ status: 'syncing', lastError: null });

  const ops = await operationsOfLastUser();
  // Sort by creation time (FIFO)
  ops.sort((a, b) => a.createdAt - b.createdAt);

  let allSucceeded = true;
  let retryableFailure = false;
  let refusal: string | null = null;
  const conflicts: QueuedConflict[] = [];

  for (const op of ops) {
    if (!isQueuedByLastUser(op)) break;
    try {
      await executeSync(op);
      announceCommitted(op);
      await removeCommitted(op);
    } catch (err) {
      if (err instanceof UserChangedError) break;
      if (err instanceof UnsendableError) {
        console.warn(`[sync] discarding ${op.id}: ${err.message}`);
        await pendingOps.remove(op.id);
        continue;
      }
      if (isSignInNeeded(err)) {
        allSucceeded = false;
        setState({ lastError: SIGN_IN_TO_SYNC });
        break;
      }
      const refusedWith = refusalMessage(err);
      if (refusedWith) {
        // the server will refuse it again, so drop it instead of counting an attempt
        await pendingOps.remove(op.id);
        notifications.show({ title: 'Edit refused', message: refusedWith, color: 'red' });
        refusal = refusedWith;
        setState({ lastError: refusedWith });
        continue;
      }
      allSucceeded = false;
      if (err instanceof ConflictError) {
        // stays queued until the user picks a side, and is not a failed attempt
        conflicts.push(...err.conflicts.map((conflict) => ({ ...conflict, operationId: op.id })));
        continue;
      }
      const message = err instanceof Error ? err.message : String(err);
      const failures = op.attempts + 1;
      await pendingOps.updateAttempts(op.id, message);
      if (failures >= MAX_SYNC_ATTEMPTS) {
        console.warn(`[sync] no more automatic retries for op ${op.id} after ${failures} attempts: ${message}`);
        continue;
      }
      if (isRetryableError(err)) retryableFailure = true;
      // Stop on first transient error (server might be down)
      if (isTransientError(err)) {
        setState({ status: 'error', lastError: message });
        break;
      }
    }
  }

  const remaining = (await operationsOfLastUser()).length;
  setState({
    status: statusAfterSync(conflicts.length, allSucceeded),
    pendingCount: remaining,
    lastSyncAt: allSucceeded ? Date.now() : syncState.lastSyncAt,
    lastError: allSucceeded ? refusal : syncState.lastError,
    conflicts,
  });

  if (retryableFailure) {
    scheduleRetry();
  } else {
    retriesSinceSuccess = 0;
  }
}

function statusAfterSync(conflictCount: number, allSucceeded: boolean): SyncStatus {
  if (conflictCount > 0) return 'conflicts';
  return allSucceeded ? 'idle' : 'error';
}

/**
 * Merge one queued edit against the branch head and commit it. A feature the
 * branch does not hold has no "theirs", so the edit goes as it stands.
 */
async function executeSync(op: PendingOperation): Promise<void> {
  const update = featureUpdate(op);
  if (!update) {
    throw new UnsendableError(`op ${op.id} carries no branch to sync to`);
  }

  const head = await fetchBranchFeature(update.branchId, op.resourceId);
  if (head) {
    const theirs: FeatureVersion = {
      id: head.id,
      properties: head.properties,
      geometry: head.geometry ?? undefined,
    };
    const mergeResult = threeWayMerge(update.base, update.ours, theirs);
    if (mergeResult.conflicts.length > 0) {
      throw new ConflictError(mergeResult.conflicts);
    }
    if (mergeResult.resolved.length > 0) {
      const merged = mergeResult.resolved[0];
      update.properties = merged.mergedProperties;
      if (merged.mergedGeometry) {
        update.geometry = merged.mergedGeometry;
      }
    }
  }

  if (!isQueuedByLastUser(op)) throw new UserChangedError();
  await commitFeatureUpdate(update.branchId, op.resourceId, update.properties, update.geometry);
}

/** Error thrown when conflicts are detected */
export class ConflictError extends Error {
  conflicts: MergeConflict[];
  constructor(conflicts: MergeConflict[]) {
    super(`${conflicts.length} conflict(s) detected`);
    this.conflicts = conflicts;
  }
}

/** A queue entry an older build wrote that this one has no way to send. */
class UnsendableError extends Error {}

class UserChangedError extends Error {}

function isTransientError(err: unknown): boolean {
  return err instanceof PtolemyRequestError && isUnreachableStatus(err.status);
}

function isRetryableError(err: unknown): boolean {
  if (!(err instanceof PtolemyRequestError)) return false;
  return err.status === 0 || err.status === 429 || err.status >= 500;
}

const UNAUTHORIZED = 401;
const FORBIDDEN = 403;
const SIGN_IN_TO_SYNC = 'Sign in to send the edits waiting here.';

function isSignInNeeded(err: unknown): boolean {
  return err instanceof PtolemyRequestError && err.status === UNAUTHORIZED;
}

const NO_WRITE_ACCESS = 'you do not have write access to this branch';

/** Why the server refused the commit outright, or null when it did not. */
function refusalMessage(err: unknown): string | null {
  if (!(err instanceof PtolemyRequestError)) return null;
  if (err.status !== FORBIDDEN) return null;
  return err.responseText.trim() || NO_WRITE_ACCESS;
}

// ─── Auto-sync on reconnect ─────────────────────────────────────────

let initialized = false;

/** Initialize the sync engine — call once at app startup */
export function initSync(): void {
  if (initialized) return;
  initialized = true;

  // Sync when coming back online
  window.addEventListener('online', () => {
    console.log('[sync] Back online — syncing pending changes…');
    scheduleSyncSoon();
  });

  useAuthStore.subscribe((state, previous) => {
    if (state.lastUserId !== previous.lastUserId) {
      setState({ status: 'idle', lastError: null, conflicts: [] });
    }
    if (state.token !== null && state.token !== previous.token) void syncIfQueued();
  });

  void syncIfQueued();
}

/** Discard the pending operations of this user (e.g. user wants to reset) */
export async function discardPending(): Promise<void> {
  for (const op of await operationsOfLastUser()) await pendingOps.remove(op.id);
  if (syncTimer) clearTimeout(syncTimer);
  retriesSinceSuccess = 0;
  setState({ pendingCount: 0, status: 'idle', lastError: null, conflicts: [] });
}

/** Clear conflicts (after user resolves them) */
export function clearConflicts(): void {
  setState({ conflicts: [], status: 'idle' });
}
