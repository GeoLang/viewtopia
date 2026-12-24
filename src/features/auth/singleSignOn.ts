import { LIVE_DOCUMENT_PARAM } from '../../live/api';
import { useLiveStore } from '../../live/liveStore';
import { requireRedirect } from './accountRequest';
import { keepMapBeforeSignOn } from './mapBeforeSignOn';
import { type SignOnPurpose, storeStartedSignOn } from './startedSignOn';

const VERIFIER_BYTES = 32;

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

async function codeChallenge(verifier: string): Promise<string> {
  // browsers have crypto.subtle only on https and localhost
  if (!window.isSecureContext) {
    throw new Error('Single sign-on works only when this page is opened over https.');
  }
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

function searchForReturn(): string {
  const parameters = new URLSearchParams(location.search);
  const { documentId, guest } = useLiveStore.getState();
  if (documentId !== null && !guest) parameters.set(LIVE_DOCUMENT_PARAM, documentId);
  return parameters.toString();
}

export async function startSingleSignOn(startPath: string, purpose: SignOnPurpose): Promise<void> {
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(VERIFIER_BYTES)));
  const query = new URLSearchParams({
    return_to: `${location.origin}${location.pathname}`,
    code_challenge: await codeChallenge(verifier),
  });
  const address = `${startPath}?${query}`;
  await requireRedirect(address);
  storeStartedSignOn({
    verifier,
    purpose,
    search: searchForReturn(),
    keptMapId: await keepMapBeforeSignOn(),
  });
  location.assign(address);
}
