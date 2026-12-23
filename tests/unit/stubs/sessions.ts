import { act } from '@testing-library/react';
import { vi } from 'vitest';
import { useAuthStore } from '../../../src/features/auth/store';
import { jwtSubject } from '../../../src/lib/jwt';

let issued = 0;

export function sessionToken(subject: string): string {
  issued += 1;
  const claims = { sub: subject, exp: Math.floor(Date.now() / 1000) + 3600, jti: issued };
  return `header.${btoa(JSON.stringify(claims))}.signature`;
}

export function signedInSubject(): string | null {
  const { token } = useAuthStore.getState();
  return token === null ? null : jwtSubject(token);
}

export async function signIn(subject: string): Promise<void> {
  vi.stubGlobal('fetch', async () => ({
    ok: true,
    json: async () => ({ token: sessionToken(subject), user: { name: subject } }),
  }));
  await act(async () => {
    await useAuthStore.getState().login(`${subject}@example.com`, 'password');
  });
}
