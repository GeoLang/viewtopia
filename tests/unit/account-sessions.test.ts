import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { changePassword, connectSignOn } from '../../src/features/auth/accountApi';
import { useAccountDialogStore } from '../../src/features/auth/accountDialog';
import { endRefusedSession, useAuthStore } from '../../src/features/auth/store';
import { sessionToken } from './stubs/sessions';

type Answer = (path: string, init: RequestInit) => Response | Promise<Response>;

const requests: { path: string; authorization: string | null }[] = [];

function answerWith(answer: Answer): void {
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    requests.push({ path, authorization: new Headers(init.headers).get('Authorization') });
    return answer(path, init);
  });
}

const refused = (status: number, body: object = {}) => Response.json(body, { status });

let token: string;

beforeEach(() => {
  requests.length = 0;
  token = sessionToken('ada');
  useAccountDialogStore.getState().close();
  useAuthStore.setState({ loggedIn: true, user: { name: 'Ada' }, token, error: null });
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

it('ends the session on the server with the token it already forgot', async () => {
  answerWith(() => {
    expect(useAuthStore.getState().token).toBeNull();
    return new Response(null, { status: 204 });
  });
  await useAuthStore.getState().signOut('here');
  await useAuthStore.setState({ token });
  await useAuthStore.getState().signOut('everywhere');

  expect(requests).toEqual([
    { path: '/api/v1/auth/logout', authorization: `Bearer ${token}` },
    { path: '/api/v1/auth/logout-all', authorization: `Bearer ${token}` },
  ]);
});

it('reports other sessions that stay open, and forgets the token anyway', async () => {
  answerWith(() => refused(401));
  await expect(useAuthStore.getState().signOut('everywhere')).rejects.toThrow('session has ended');
  expect(useAuthStore.getState().token).toBeNull();

  useAuthStore.setState({ token });
  await expect(useAuthStore.getState().signOut('here')).resolves.toBeUndefined();
});

it('keeps the session through a password change, whose old token ends before the answer', async () => {
  const renewed = sessionToken('ada');
  answerWith(() => {
    endRefusedSession();
    return Response.json({ token: renewed, user: { name: 'Ada' } });
  });
  await changePassword('old password', 'new password');

  expect(useAuthStore.getState().token).toBe(renewed);
  expect(useAccountDialogStore.getState().dialog).toBeNull();
});

it.each([
  ['a password change', () => changePassword('wrong', 'new password')],
  ['a connection', () => connectSignOn({ code: 'code', verifier: 'verifier', password: 'wrong' })],
])('takes the 401 of %s for a wrong password while the session is open', async (_name, attempt) => {
  answerWith((path) => (path.endsWith('/users/me') ? Response.json({}) : refused(401)));
  await expect(attempt()).rejects.toThrow('That password is not right.');
  expect(useAuthStore.getState().token).toBe(token);

  answerWith(() => refused(401));
  await expect(attempt()).rejects.toThrow('session has ended');
  expect(useAuthStore.getState().token).toBeNull();
  expect(useAccountDialogStore.getState().dialog).toMatchObject({ kind: 'sign-in' });
});
