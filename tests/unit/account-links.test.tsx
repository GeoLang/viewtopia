import '@testing-library/jest-dom/vitest';
import { MantineProvider } from '@mantine/core';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const keptMaps = vi.hoisted(() => new Map<string, { id: string }>());
vi.mock('../../src/offline/db', () => ({
  mapsBeforeSignOn: {
    getAll: async () => [...keptMaps.values()],
    get: async (id: string) => keptMaps.get(id),
    put: async (kept: { id: string }) => void keptMaps.set(kept.id, structuredClone(kept)),
    remove: async (id: string) => void keptMaps.delete(id),
  },
}));

import { AccountDialogs } from '../../src/features/auth/AccountDialogs';
import { useAccountDialogStore } from '../../src/features/auth/accountDialog';
import { takeAccountLink } from '../../src/features/auth/accountLink';
import { openAccountLink } from '../../src/features/auth/openAccountLink';
import { startSingleSignOn } from '../../src/features/auth/singleSignOn';
import { takeStartedSignOn } from '../../src/features/auth/startedSignOn';
import { useAuthStore } from '../../src/features/auth/store';
import { FRAMED_AT_START_GENERATION, useAgentLayerStore } from '../../src/store/agentLayers';
import { useDrawStore } from '../../src/store/draw';
import { sessionToken } from './stubs/sessions';

const METHODS = {
  password: true,
  signup: true,
  password_reset_email: true,
  single_sign_on: { name: 'Keycloak', start: '/api/v1/auth/sso/start' },
};

const answers = new Map<string, () => Response>();
const bodies = new Map<string, unknown>();

async function openPageAt(address: string): Promise<void> {
  history.replaceState(null, '', address);
  const link = takeAccountLink();
  const started = takeStartedSignOn();
  await act(() => openAccountLink(link, started));
  render(
    <MantineProvider>
      <AccountDialogs />
    </MantineProvider>,
  );
}

function logInWithPassword(): void {
  fireEvent.change(screen.getByLabelText('Email or username'), { target: { value: 'ada@example.com' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret-pass' } });
  fireEvent.click(screen.getByRole('button', { name: 'Login' }));
}

beforeEach(() => {
  keptMaps.clear();
  answers.clear();
  bodies.clear();
  answers.set('/api/v1/auth/methods', () => Response.json(METHODS));
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    if (init.redirect === 'manual') return { type: 'opaqueredirect' };
    if (init.body) bodies.set(path, JSON.parse(String(init.body)));
    const answer = answers.get(path);
    if (!answer) throw new Error(`nothing answers ${path}`);
    return answer();
  });
  sessionStorage.clear();
  useAccountDialogStore.getState().close();
  useAuthStore.setState({ loggedIn: false, user: null, token: null, error: null });
  useAgentLayerStore.setState({ layers: [], rasterLayers: [], markers: [] });
  useDrawStore.setState({ features: [] });
});

afterEach(() => {
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
});

it.each(['sso_code', 'sso_error', 'password_reset', 'invitation'])(
  'removes #%s from the address bar and keeps the query',
  (parameter) => {
    history.replaceState(null, '', `/?mode=chat#${parameter}=secret`);
    expect(takeAccountLink()).toEqual({ parameter, value: 'secret' });
    expect(location.href).toBe(`${location.origin}/?mode=chat`);
  },
);

it('leaves the hash of a camera link alone', () => {
  history.replaceState(null, '', '/#cam=1,2,3,0,-90&renderer=cesium');
  expect(takeAccountLink()).toBeNull();
  expect(location.hash).toBe('#cam=1,2,3,0,-90&renderer=cesium');
});

describe('single sign-on', () => {
  const LAYER = {
    id: 'harbour',
    name: 'harbour',
    color: '#38bdf8',
    geojson: {
      type: 'FeatureCollection' as const,
      features: [
        {
          type: 'Feature' as const,
          properties: {},
          geometry: { type: 'Point' as const, coordinates: [12.33, 45.44] },
        },
      ],
    },
  };
  const DRAWN = {
    id: 'drawn',
    type: 'Point' as const,
    coords: [[12, 45]] as [number, number][],
    color: '#fff',
    lineWidth: 2,
  };

  async function leaveForProvider(purpose: 'sign-in' | 'connect'): Promise<void> {
    await startSingleSignOn(METHODS.single_sign_on.start, purpose);
    useAgentLayerStore.setState({ layers: [] });
    useDrawStore.setState({ features: [] });
  }

  it('puts back the map and the query, and exchanges the code with the stored verifier', async () => {
    history.replaceState(null, '', '/?invite=project-token');
    useAgentLayerStore.setState({ layers: [LAYER] });
    useDrawStore.setState({ features: [DRAWN] });
    await leaveForProvider('sign-in');
    const token = sessionToken('ada');
    answers.set('/api/v1/auth/sso/exchange', () => Response.json({ token, user: {} }));

    await openPageAt('/#sso_code=code-1');

    await waitFor(() => expect(useAuthStore.getState().token).toBe(token));
    expect(bodies.get('/api/v1/auth/sso/exchange')).toEqual({
      code: 'code-1',
      code_verifier: expect.stringMatching(/^[\w-]{43}$/),
    });
    expect(`${location.search}${location.hash}`).toBe('?invite=project-token');
    expect(useAgentLayerStore.getState().layers.map(({ id }) => id)).toEqual(['harbour']);
    expect(useDrawStore.getState().features).toEqual([DRAWN]);
    expect(sessionStorage).toHaveLength(0);
    expect(keptMaps.size).toBe(0);
  });

  it('puts back the map when the user returns without an answer', async () => {
    useAgentLayerStore.setState({ layers: [LAYER], generation: 3 });
    await leaveForProvider('sign-in');

    await openPageAt('/');

    expect(useAgentLayerStore.getState().layers.map(({ id }) => id)).toEqual(['harbour']);
    expect(useAgentLayerStore.getState().generation).toBe(FRAMED_AT_START_GENERATION);
    expect(useAccountDialogStore.getState().dialog).toBeNull();
  });

  it('shows the refusal of the server', async () => {
    await leaveForProvider('sign-in');
    answers.set('/api/v1/auth/sso/exchange', () =>
      Response.json({ error: 'the address is not verified', code: 'email_not_verified' }, { status: 403 }),
    );
    await openPageAt('/#sso_code=code-1');
    expect(await screen.findByText('The address is not verified.')).toBeInTheDocument();
  });

  it('offers the connection after a password login to an account that existed', async () => {
    await leaveForProvider('sign-in');
    answers.set('/api/v1/auth/sso/exchange', () =>
      Response.json({ error: 'exists', code: 'account_exists' }, { status: 409 }),
    );
    answers.set('/api/v1/auth/login', () => Response.json({ token: sessionToken('ada'), user: {} }));
    await openPageAt('/#sso_code=code-1');
    await screen.findByText(/already exists/);
    logInWithPassword();
    expect(await screen.findByRole('button', { name: 'Connect Keycloak' })).toBeInTheDocument();
  });

  it('signs nobody in with a code this tab did not ask for', async () => {
    await openPageAt('/#sso_code=somebody-elses');
    expect(await screen.findByText(/started in another window/)).toBeInTheDocument();
    expect(bodies.size).toBe(0);
  });
});

it('opens an invitation after the sign-in it needs', async () => {
  answers.set('/api/v1/auth/login', () => Response.json({ token: sessionToken('ada'), user: {} }));
  answers.set('/tiles/v1/orgs/invitations/preview', () =>
    Response.json({ organization_name: '<b>Surveyors</b>', role: 'member' }),
  );
  await openPageAt('/#invitation=invitation-token');
  await screen.findByText(/to answer the invitation/);
  logInWithPassword();
  expect(await screen.findByText('You are invited to <b>Surveyors</b> as a member.')).toBeInTheDocument();
  expect(bodies.get('/tiles/v1/orgs/invitations/preview')).toEqual({ token: 'invitation-token' });
});

it('hides what the server does not offer', async () => {
  answers.set('/api/v1/auth/methods', () =>
    Response.json({ ...METHODS, password: false, signup: false, password_reset_email: false }),
  );
  await openPageAt('/#sso_error=access_denied');
  expect(await screen.findByRole('button', { name: 'Log in with Keycloak' })).toBeInTheDocument();
  expect(screen.getByText('The single sign-on was cancelled.')).toBeInTheDocument();
  expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
  expect(screen.queryByText('Create account')).not.toBeInTheDocument();
});
