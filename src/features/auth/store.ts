import { create } from 'zustand';
import { browserStorage } from '../../lib/browserStorage';
import { jwtExpired, jwtSubject } from '../../lib/jwt';
import { useAccountDialogStore } from './accountDialog';
import { accountRequest, AccountRequestError, UNAUTHORIZED } from './accountRequest';

/**
 * Authentication state. JWT auth against tiletopia, whose sign-in routes all
 * answer `{ token, user }`. The session is persisted to localStorage under
 * `viewtopia_auth` and restored on load.
 */

export interface AuthUser {
  name?: string;
  email?: string;
}

interface Session {
  token: string;
  user?: AuthUser;
}

interface AuthState {
  loggedIn: boolean;
  user: AuthUser | null;
  token: string | null;
  lastUserId: string | null;
  error: string | null;
  login: (email: string, password: string) => Promise<boolean>;
  register: (name: string, email: string, password: string) => Promise<boolean>;
  exchangeSignOnCode: (code: string, verifier: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  /** forgets the session in this browser only */
  logout: () => void;
  /** also ends the session on tiletopia, or every session of the account */
  signOut: (scope: 'here' | 'everywhere') => Promise<void>;
  setError: (error: string | null) => void;
}

const KEY = 'viewtopia_auth';
const LAST_USER_KEY = 'viewtopia_last_user';

function persist(user: AuthUser | null, token: string | null): void {
  if (user && token) {
    browserStorage().setItem(KEY, JSON.stringify({ user, token }));
  } else {
    browserStorage().removeItem(KEY);
  }
}

function startSession(user: AuthUser, token: string) {
  const lastUserId = jwtSubject(token);
  persist(user, token);
  if (lastUserId !== null) browserStorage().setItem(LAST_USER_KEY, lastUserId);
  return { loggedIn: true, user, token, lastUserId, error: null };
}

// A stored token outlives the tab, so a session left overnight comes back dead.
// Restoring it anyway shows the user as signed in and lets every gated call fail
// with whichever service refuses first, which reads as a broken feature rather
// than a finished session.
function restore(): { user: AuthUser | null; token: string | null } {
  try {
    const saved = browserStorage().getItem(KEY);
    if (saved) {
      const d = JSON.parse(saved);
      if (d.token && d.user && !jwtExpired(d.token)) return { user: d.user, token: d.token };
      browserStorage().removeItem(KEY);
    }
  } catch {
    /* ignore corrupt storage */
  }
  return { user: null, token: null };
}

const init = restore();

function signInRefusal(failure: unknown): string {
  if (!(failure instanceof AccountRequestError)) throw failure;
  return failure.status === UNAUTHORIZED
    ? 'That email and password do not match an account.'
    : failure.message;
}

// tiletopia ends the old session before it answers a password change with the new token
let isPasswordChanging = false;

export const useAuthStore = create<AuthState>((set, get) => ({
  loggedIn: !!init.token,
  user: init.user,
  token: init.token,
  lastUserId: init.token ? jwtSubject(init.token) : browserStorage().getItem(LAST_USER_KEY),
  error: null,

  login: async (email, password) => {
    if (!email || !password) {
      set({ error: 'Please enter email and password' });
      return false;
    }
    try {
      const { token, user } = await accountRequest<Session>('/api/v1/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      set(startSession(user || { email }, token));
      return true;
    } catch (failure) {
      set({ error: signInRefusal(failure) });
      return false;
    }
  },

  register: async (name, email, password) => {
    try {
      const { token, user } = await accountRequest<Session>('/api/v1/auth/signup', {
        method: 'POST',
        body: { email, password, name },
      });
      set(startSession(user || { name, email }, token));
      return true;
    } catch (failure) {
      set({ error: signInRefusal(failure) });
      return false;
    }
  },

  exchangeSignOnCode: async (code, verifier) => {
    const { token, user } = await accountRequest<Session>('/api/v1/auth/sso/exchange', {
      method: 'POST',
      body: { code, code_verifier: verifier },
    });
    set(startSession(user || {}, token));
  },

  changePassword: async (currentPassword, newPassword) => {
    isPasswordChanging = true;
    try {
      const { token, user } = await accountRequest<Session>('/api/v1/auth/password/change', {
        method: 'POST',
        body: { current_password: currentPassword, new_password: newPassword },
        token: get().token,
      });
      set(startSession(user || {}, token));
    } finally {
      isPasswordChanging = false;
    }
  },

  logout: () => {
    persist(null, null);
    set({ loggedIn: false, user: null, token: null, error: null });
  },

  signOut: async (scope) => {
    const { token, logout } = get();
    logout();
    try {
      await accountRequest(scope === 'here' ? '/api/v1/auth/logout' : '/api/v1/auth/logout-all', {
        method: 'POST',
        token,
      });
    } catch (failure) {
      const hadEnded = failure instanceof AccountRequestError && failure.status === UNAUTHORIZED;
      // after a 401 the other sessions of the account are still open
      if (scope === 'everywhere' || !hadEnded) throw failure;
    }
  },

  setError: (error) => set({ error }),
}));

function endSession(): void {
  const stored = restore();
  // a password change in another tab stores a new token there while this tab has the ended one
  if (stored.user && stored.token && stored.token !== useAuthStore.getState().token) {
    useAuthStore.setState(startSession(stored.user, stored.token));
    return;
  }
  useAuthStore.getState().logout();
  useAccountDialogStore.getState().open({
    kind: 'sign-in',
    view: 'login',
    notice: 'Your session ended. Log in again to continue. Your map stays as it is.',
  });
}

/**
 * Current auth token for API requests (mirrors vanilla getAuthToken). A session
 * past its `exp` ends here rather than going out on the wire, which is what
 * covers the websockets: a browser cannot read the status behind a refused
 * upgrade, so a dead token there only ever shows up as a reconnect loop.
 */
export function getAuthToken(): string | null {
  const { token } = useAuthStore.getState();
  if (token === null || !jwtExpired(token)) return token;
  endSession();
  return useAuthStore.getState().token;
}

/**
 * A platform service refused a call the viewer had signed. Anything the client
 * clock hid from `getAuthToken` shows up here instead, so the session ends the
 * same way. An anonymous read has no session to lose.
 */
export function endRefusedSession(): void {
  if (useAuthStore.getState().token === null || isPasswordChanging) return;
  endSession();
}

export function signedInUserId(): string | null {
  const { token } = useAuthStore.getState();
  return token === null ? null : jwtSubject(token);
}

/** Whether a user is authenticated (mirrors vanilla isAuthenticated). */
export function isAuthenticated(): boolean {
  return useAuthStore.getState().loggedIn;
}
