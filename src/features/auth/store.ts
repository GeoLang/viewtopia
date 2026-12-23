import { create } from 'zustand';
import { notifications } from '@mantine/notifications';
import { isSessionToken, jwtExpired, jwtSubject } from '../../lib/jwt';

/**
 * Authentication state (ported from vanilla auth.js). JWT auth against the
 * TileTopia backend: POST /api/v1/auth/login and /api/v1/auth/signup, both
 * returning `{ token, user }`. Also an API-key path. The session is persisted
 * to localStorage under `viewtopia_auth` and restored on load.
 */

export interface AuthUser {
  name?: string;
  email?: string;
}

interface AuthState {
  loggedIn: boolean;
  user: AuthUser | null;
  token: string | null;
  lastUserId: string | null;
  error: string | null;
  login: (email: string, password: string) => Promise<boolean>;
  register: (name: string, email: string, password: string) => Promise<boolean>;
  loginWithApiKey: (key: string) => void;
  logout: () => void;
  setError: (error: string | null) => void;
}

const KEY = 'viewtopia_auth';
const LAST_USER_KEY = 'viewtopia_last_user';

function persist(user: AuthUser | null, token: string | null): void {
  if (user && token) {
    localStorage.setItem(KEY, JSON.stringify({ user, token }));
  } else {
    localStorage.removeItem(KEY);
  }
}

function userIdOf(token: string): string {
  // API keys have no subject claim
  return jwtSubject(token) ?? `api-key-${token.slice(-6)}`;
}

function startSession(user: AuthUser, token: string) {
  const lastUserId = userIdOf(token);
  persist(user, token);
  localStorage.setItem(LAST_USER_KEY, lastUserId);
  return { loggedIn: true, user, token, lastUserId, error: null };
}

// A stored token outlives the tab, so a session left overnight comes back dead.
// Restoring it anyway shows the user as signed in and lets every gated call fail
// with whichever service refuses first, which reads as a broken feature rather
// than a finished session.
function restore(): { user: AuthUser | null; token: string | null } {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) {
      const d = JSON.parse(saved);
      if (d.token && d.user && !jwtExpired(d.token)) return { user: d.user, token: d.token };
      localStorage.removeItem(KEY);
    }
  } catch {
    /* ignore corrupt storage */
  }
  return { user: null, token: null };
}

const init = restore();

export const useAuthStore = create<AuthState>((set) => ({
  loggedIn: !!init.token,
  user: init.user,
  token: init.token,
  lastUserId: init.token ? userIdOf(init.token) : localStorage.getItem(LAST_USER_KEY),
  error: null,

  login: async (email, password) => {
    if (!email || !password) {
      set({ error: 'Please enter email and password' });
      return false;
    }
    try {
      const res = await fetch('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (res.ok) {
        const data = await res.json();
        set(startSession(data.user || { email }, data.token));
        return true;
      }
      const err = await res.json().catch(() => ({ message: 'Login failed' }));
      set({ error: err.error || err.message || 'Invalid credentials' });
      return false;
    } catch (e) {
      set({ error: `Connection error: ${(e as Error).message}` });
      return false;
    }
  },

  register: async (name, email, password) => {
    try {
      const res = await fetch('/api/v1/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, name }),
      });
      if (res.ok) {
        // signup returns { token, user }; log the new user straight in.
        const data = await res.json();
        set(startSession(data.user || { name, email }, data.token));
        return true;
      }
      const err = await res.json().catch(() => ({ message: 'Registration failed' }));
      set({ error: err.error || err.message || 'Registration failed' });
      return false;
    } catch (e) {
      set({ error: `Connection error: ${(e as Error).message}` });
      return false;
    }
  },

  loginWithApiKey: (key) => {
    const trimmed = key.trim();
    if (!trimmed) return;
    set(startSession({ name: 'API Key User' }, trimmed));
  },

  logout: () => {
    persist(null, null);
    set({ loggedIn: false, user: null, token: null, error: null });
  },

  setError: (error) => set({ error }),
}));

const EXPIRED_NOTIFICATION_ID = 'auth-session-expired';

/**
 * Both ways a session can end land here, so the user is signed out and told
 * once however many calls were in flight. The id is what makes a second call
 * replace the toast instead of stacking another one.
 */
function endSession(): void {
  useAuthStore.getState().logout();
  notifications.show({
    id: EXPIRED_NOTIFICATION_ID,
    title: 'Session expired',
    message: 'Sign in again to continue.',
    color: 'yellow',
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
  return null;
}

/**
 * A platform service refused a call the viewer had signed. Anything the client
 * clock hid from `getAuthToken` shows up here instead, so the session ends the
 * same way. Only a session token can end: an API key that is wrong or revoked
 * is a different failure, and an anonymous read has no session to lose.
 */
export function endRefusedSession(): void {
  const { token } = useAuthStore.getState();
  if (token === null || !isSessionToken(token)) return;
  endSession();
}

export function signedInUserId(): string | null {
  const { token } = useAuthStore.getState();
  return token === null ? null : userIdOf(token);
}

/** Whether a user is authenticated (mirrors vanilla isAuthenticated). */
export function isAuthenticated(): boolean {
  return useAuthStore.getState().loggedIn;
}
