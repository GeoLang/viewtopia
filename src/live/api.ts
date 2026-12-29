import { apiHeaders, noticeRefusal } from '../lib/apiAuth';
import { isUnreachableStatus, unreachableMessage } from '../offline/backends';
import type {
  AssetSnapshot,
  LiveDocument,
  LiveDocumentSummary,
  LiveLinkResolution,
  LiveRole,
  ReadingAlert,
  RegionWatch,
  WatchReadingEntry,
  WatchReducer,
  WatchRegion,
  ThresholdOp,
} from './types';

const AGORA_BASE = '/agora';

/** what a call that never reached agora is reported as */
const NO_RESPONSE = 0;

export interface LiveMember {
  userId: string;
  role: LiveRole;
}

export interface LiveDocumentDetail extends LiveDocumentSummary {
  members: LiveMember[];
  state?: LiveDocument;
}

/**
 * A refusal agora explained. `reason` is its own wording, safe to show a user,
 * and empty when the response carried no explanation.
 */
export class AgoraRequestError extends Error {
  status: number;
  reason: string;
  constructor(status: number, reason: string, message: string) {
    super(isUnreachableStatus(status) ? unreachableMessage('agora', status) : message);
    this.status = status;
    this.reason = reason;
  }
}

/** What the UI shows for a failed call: the fallback, plus agora's own reason when it gave one. */
export function agoraErrorText(failure: unknown, fallback: string): string {
  if (failure instanceof AgoraRequestError && isUnreachableStatus(failure.status)) {
    return failure.message;
  }
  if (failure instanceof AgoraRequestError && failure.reason) {
    return `${fallback}: ${failure.reason}`;
  }
  return fallback;
}

async function refusalReason(response: Response): Promise<string> {
  const body: unknown = await response.json().catch(() => null);
  if (typeof body !== 'object' || body === null) return '';
  const { error } = body as { error?: unknown };
  return typeof error === 'string' ? error : '';
}

async function agoraFetch(path: string, init?: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`${AGORA_BASE}${path}`, {
      ...init,
      headers: apiHeaders(init?.headers),
    });
  } catch {
    // nothing answered, so agora gave no reason of its own
    throw new AgoraRequestError(NO_RESPONSE, '', unreachableMessage('agora', NO_RESPONSE));
  }
  if (response.ok) return response;
  noticeRefusal(response.status);
  const failure = `agora ${init?.method ?? 'GET'} ${path} failed with ${response.status}`;
  const reason = await refusalReason(response);
  throw new AgoraRequestError(
    response.status,
    reason,
    reason ? `${failure}: ${reason}` : failure,
  );
}

async function agoraRequest<Result>(path: string, init?: RequestInit): Promise<Result> {
  const response = await agoraFetch(path, init);
  return (await response.json()) as Result;
}

/** What agora stored a blob as. `url` is relative to the agora base. */
export interface LiveAttachment {
  token: string;
  url: string;
}

/**
 * Store one bitmap against the document. Only a platform member with the edit
 * role may: a share link session token is refused with a 401.
 */
export function uploadAttachment(
  documentId: string,
  contentType: string,
  bytes: Uint8Array<ArrayBuffer>,
): Promise<LiveAttachment> {
  return agoraRequest(`/documents/${encodeURIComponent(documentId)}/attachments`, {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body: new Blob([bytes], { type: contentType }),
  });
}

/** Where a browser reads an attachment the document points at. */
export function attachmentSourceUrl(path: string): string {
  return `${AGORA_BASE}${path}`;
}

export function createLiveDocument(
  name: string,
  projectId?: string | null,
): Promise<LiveDocumentSummary> {
  return agoraRequest('/documents', {
    method: 'POST',
    body: JSON.stringify(projectId ? { name, projectId } : { name }),
  });
}

export function listLiveDocuments(): Promise<LiveDocumentSummary[]> {
  return agoraRequest('/documents');
}

export function fetchLiveDocument(documentId: string): Promise<LiveDocumentDetail> {
  return agoraRequest(`/documents/${encodeURIComponent(documentId)}`);
}

function memberPath(documentId: string, userId: string): string {
  return `/documents/${encodeURIComponent(documentId)}/members/${encodeURIComponent(userId)}`;
}

/** Adds the member or changes their role, whichever the row needs. */
export async function setLiveMember(
  documentId: string,
  userId: string,
  role: LiveRole,
): Promise<void> {
  await agoraFetch(memberPath(documentId, userId), {
    method: 'PUT',
    body: JSON.stringify({ role }),
  });
}

export async function removeLiveMember(documentId: string, userId: string): Promise<void> {
  await agoraFetch(memberPath(documentId, userId), { method: 'DELETE' });
}

export function createShareLink(documentId: string, role: LiveRole): Promise<{ token: string }> {
  return agoraRequest(`/documents/${encodeURIComponent(documentId)}/links`, {
    method: 'POST',
    body: JSON.stringify({ role }),
  });
}

export interface ShareLink {
  id: string;
  role: LiveRole;
  createdBy: string;
  createdAt: string;
}

export function listShareLinks(documentId: string): Promise<ShareLink[]> {
  return agoraRequest(`/documents/${encodeURIComponent(documentId)}/links`);
}

export async function revokeShareLink(documentId: string, linkId: string): Promise<void> {
  await agoraFetch(`/documents/${encodeURIComponent(documentId)}/links/${encodeURIComponent(linkId)}`, {
    method: 'DELETE',
  });
}

export function resolveShareLink(token: string): Promise<LiveLinkResolution> {
  return agoraRequest(`/links/${encodeURIComponent(token)}`);
}

/** A producer allowed to send readings into this document. */
export interface LiveFeed {
  id: string;
  name: string;
  intervalSeconds: number;
  createdBy: string;
  createdAt: string;
}

/** A new feed, plus the token that opens the ingest socket. Agora shows it once. */
export interface LiveFeedWithToken {
  id: string;
  name: string;
  intervalSeconds: number;
  token: string;
}

function feedsPath(documentId: string): string {
  return `/documents/${encodeURIComponent(documentId)}/feeds`;
}

export function listFeeds(documentId: string): Promise<LiveFeed[]> {
  return agoraRequest(feedsPath(documentId));
}

export function createFeed(
  documentId: string,
  name: string,
  intervalSeconds: number,
): Promise<LiveFeedWithToken> {
  return agoraRequest(feedsPath(documentId), {
    method: 'POST',
    body: JSON.stringify({ name, intervalSeconds }),
  });
}

export async function deleteFeed(documentId: string, feedId: string): Promise<void> {
  await agoraFetch(`${feedsPath(documentId)}/${encodeURIComponent(feedId)}`, {
    method: 'DELETE',
  });
}

/** What a new region watch is registered with. */
export interface NewRegionWatch {
  name: string;
  layer: string;
  region: WatchRegion;
  reducer: WatchReducer;
  intervalSeconds: number;
  thresholdOp?: ThresholdOp;
  thresholdValue?: number;
  webhookUrl?: string;
  webhookSecret?: string;
}

function watchesPath(documentId: string): string {
  return `/documents/${encodeURIComponent(documentId)}/watches`;
}

function watchPath(documentId: string, watchId: string): string {
  return `${watchesPath(documentId)}/${encodeURIComponent(watchId)}`;
}

export function listWatches(documentId: string): Promise<RegionWatch[]> {
  return agoraRequest(watchesPath(documentId));
}

export function createWatch(
  documentId: string,
  watch: NewRegionWatch,
): Promise<RegionWatch> {
  return agoraRequest(watchesPath(documentId), {
    method: 'POST',
    body: JSON.stringify(watch),
  });
}

export async function deleteWatch(documentId: string, watchId: string): Promise<void> {
  await agoraFetch(watchPath(documentId, watchId), { method: 'DELETE' });
}

/** One watch's readings after `since`, oldest first, as agora orders them. */
export function listWatchReadings(
  documentId: string,
  watchId: string,
  since: string,
): Promise<WatchReadingEntry[]> {
  return agoraRequest(
    `${watchPath(documentId, watchId)}/readings?since=${encodeURIComponent(since)}`,
  );
}

/** Every asset's state at a past moment, read back from agora's readings table. */
export async function assetsAt(documentId: string, at: string): Promise<AssetSnapshot[]> {
  const { assets } = await agoraRequest<{ assets: AssetSnapshot[] }>(
    `/documents/${encodeURIComponent(documentId)}/assets/at?t=${encodeURIComponent(at)}`,
  );
  return assets;
}

export interface NewReadingAlert {
  name: string;
  asset?: string;
  kind: string;
  thresholdOp: ThresholdOp;
  thresholdValue: number;
  webhookUrl?: string;
  webhookSecret?: string;
}

function readingAlertsPath(documentId: string): string {
  return `/documents/${encodeURIComponent(documentId)}/reading-alerts`;
}

export function listReadingAlerts(documentId: string): Promise<ReadingAlert[]> {
  return agoraRequest(readingAlertsPath(documentId));
}

export function createReadingAlert(documentId: string, alert: NewReadingAlert): Promise<ReadingAlert> {
  return agoraRequest(readingAlertsPath(documentId), { method: 'POST', body: JSON.stringify(alert) });
}

export async function deleteReadingAlert(documentId: string, alertId: string): Promise<void> {
  await agoraFetch(`${readingAlertsPath(documentId)}/${encodeURIComponent(alertId)}`, { method: 'DELETE' });
}

export interface LiveNotification {
  id: string;
  docId: string;
  docName: string;
  commentId: string | null;
  authorName: string;
  excerpt: string;
  createdAt: string;
  readAt: string | null;
}

export function listNotifications(): Promise<LiveNotification[]> {
  return agoraRequest('/notifications');
}

/** Marks the given notifications read, or every unread one when ids is absent. */
export async function markNotificationsRead(ids?: string[]): Promise<void> {
  await agoraFetch('/notifications/read', {
    method: 'POST',
    body: JSON.stringify(ids ? { ids } : {}),
  });
}

export const SHARE_LINK_PARAM = 'live';

export function shareLinkUrl(token: string): string {
  return `${location.origin}/?${SHARE_LINK_PARAM}=${encodeURIComponent(token)}`;
}

/** An iframe snippet for a view role share link, for posts and dashboards. */
export function embedSnippet(shareUrl: string): string {
  const url = new URL(shareUrl);
  url.searchParams.set('embed', '1');
  return `<iframe src="${url.toString()}" width="800" height="450" style="border:0" allowfullscreen></iframe>`;
}

export const COMMENT_LINK_PARAM = 'comment';
export const LIVE_DOCUMENT_PARAM = 'doc';

/**
 * A URL that opens this document at one comment thread. A session that came in
 * through a share link keeps that token, so the recipient joins the same way.
 * A member session links by document id instead, which the recipient can only
 * follow as a signed in member.
 */
export function commentLinkUrl(documentId: string, commentId: string): string {
  const url = new URL('/', location.origin);
  const liveToken = new URLSearchParams(location.search).get(SHARE_LINK_PARAM);
  if (liveToken) url.searchParams.set(SHARE_LINK_PARAM, liveToken);
  else url.searchParams.set(LIVE_DOCUMENT_PARAM, documentId);
  url.searchParams.set(COMMENT_LINK_PARAM, commentId);
  return url.toString();
}
