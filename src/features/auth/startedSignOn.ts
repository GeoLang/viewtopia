const STARTED_KEY = 'viewtopia-single-sign-on';

export type SignOnPurpose = 'sign-in' | 'connect';

export interface StartedSignOn {
  verifier: string;
  purpose: SignOnPurpose;
  search: string;
  keptMapId: string;
}

export function storeStartedSignOn(started: StartedSignOn): void {
  sessionStorage.setItem(STARTED_KEY, JSON.stringify(started));
}

export function takeStartedSignOn(): StartedSignOn | null {
  const stored = sessionStorage.getItem(STARTED_KEY);
  if (stored === null) return null;
  sessionStorage.removeItem(STARTED_KEY);
  const started = JSON.parse(stored) as StartedSignOn;
  // tiletopia redirects to the bare page address, without the query the page was opened with
  const address = new URL(location.href);
  address.search = started.search;
  history.replaceState(history.state, '', address);
  return started;
}
