import { MantineProvider } from '@mantine/core';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AccessToken } from '../../src/features/auth/accessTokenApi';
import { AccessTokenForm } from '../../src/features/auth/AccessTokenForm';

const STORED: AccessToken = {
  id: 'token-1',
  name: 'city map',
  isDefault: false,
  scopes: ['assets:read'],
  allowedUrls: ['https://example.com'],
  expiration: '2099-05-04T10:20:30Z',
};

const sent: { method?: string; path: string; body: unknown }[] = [];

function renderForm(token: AccessToken | null, onSaved = vi.fn()) {
  render(
    <MantineProvider>
      <AccessTokenForm token={token} onSaved={onSaved} onBack={() => {}} />
    </MantineProvider>,
  );
  return onSaved;
}

beforeEach(() => {
  sent.length = 0;
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    sent.push({ path, method: init.method, body: JSON.parse(String(init.body)) });
    return Response.json({ ...STORED, token: 'ttk_value' });
  });
});

afterEach(() => vi.unstubAllGlobals());

it('sends null for a limit that is not set, which tiletopia reads as no limit', async () => {
  const onSaved = renderForm(null);
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'web map' } });
  fireEvent.change(screen.getByLabelText('Last day it works (UTC)'), { target: { value: '2099-01-02' } });
  fireEvent.click(screen.getByRole('button', { name: 'Make token' }));

  await waitFor(() => expect(onSaved).toHaveBeenCalledWith('ttk_value'));
  expect(sent).toEqual([
    {
      method: 'POST',
      path: '/v2/tokens',
      body: {
        name: 'web map',
        scopes: ['assets:read'],
        assetIds: null,
        allowedUrls: null,
        expiration: '2099-01-02T23:59:59Z',
      },
    },
  ]);
});

it('leaves out the limits that did not change, since a changed one ends the old value', async () => {
  const onSaved = renderForm(STORED);
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'renamed' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(sent[0]).toEqual({
    method: 'PATCH',
    path: '/v2/tokens/token-1',
    body: { name: 'renamed', scopes: ['assets:read'] },
  });

  fireEvent.change(screen.getByLabelText('Last day it works (UTC)'), { target: { value: '' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(sent).toHaveLength(2));
  expect(sent[1].body).toEqual({ name: 'renamed', scopes: ['assets:read'], expiration: null });
});
