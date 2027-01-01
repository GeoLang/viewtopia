import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { Header } from '../../src/components/Header';
import { LOCKED_TOOL_HINT } from '../../src/components/lockedTools';
import { PhoneToolbar } from '../../src/components/PhoneToolbar';
import { useAccountDialogStore } from '../../src/features/auth/accountDialog';
import { useAuthStore } from '../../src/features/auth/store';
import { useLiveStore } from '../../src/live/liveStore';
import { useAppStore } from '../../src/store/app';

window.matchMedia = vi.fn().mockReturnValue({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

function showRibbon(group: string) {
  render(
    <MantineProvider>
      <Header />
    </MantineProvider>,
  );
  fireEvent.click(screen.getByRole('tab', { name: group }));
}

const toolButton = (name: string) => screen.getByRole('button', { name });
const openPanel = () => useAppStore.getState().activePanel;
const loginIsOpen = () => useAccountDialogStore.getState().dialog?.kind === 'sign-in';

beforeEach(() => {
  useAuthStore.setState({ token: null });
  useAccountDialogStore.setState({ dialog: null });
  useAppStore.setState({ activePanel: null });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  useAuthStore.setState({ token: null });
  useLiveStore.setState({ guest: false });
});

describe('a tool that needs an account', () => {
  it('opens the login first, and the tool after it', () => {
    showRibbon('Data');
    expect(toolButton('Assets')).toHaveAttribute('aria-description', LOCKED_TOOL_HINT);

    fireEvent.click(toolButton('Assets'));
    expect(loginIsOpen()).toBe(true);
    expect(openPanel()).toBeNull();

    useAuthStore.setState({ token: 'a-token' });
    useAccountDialogStore.getState().close();
    expect(openPanel()).toBe('assets');
  });

  it('stays closed when the login is closed without logging in, also after a later login', () => {
    showRibbon('Data');
    fireEvent.click(toolButton('Assets'));
    useAccountDialogStore.getState().close();
    expect(openPanel()).toBeNull();

    useAccountDialogStore.getState().open({ kind: 'sign-in', view: 'login' });
    useAuthStore.setState({ token: 'a-token' });
    useAccountDialogStore.getState().close();
    expect(openPanel()).toBeNull();
  });

  it('opens at once for a guest of a live map', () => {
    useLiveStore.setState({ guest: true });
    showRibbon('Data');
    expect(toolButton('Assets')).not.toHaveAttribute('aria-description');
    fireEvent.click(toolButton('Assets'));
    expect(openPanel()).toBe('assets');
    expect(loginIsOpen()).toBe(false);
  });

  it('opens at once for a member', () => {
    useAuthStore.setState({ token: 'a-token' });
    showRibbon('Data');
    fireEvent.click(toolButton('Assets'));
    expect(openPanel()).toBe('assets');
    expect(loginIsOpen()).toBe(false);
  });

  it('is locked in the menu of a phone too', async () => {
    render(
      <MantineProvider>
        <PhoneToolbar />
      </MantineProvider>,
    );
    fireEvent.click(screen.getByLabelText('All tools'));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Lidar' }));
    expect(loginIsOpen()).toBe(true);
    expect(openPanel()).toBeNull();
  });
});

it('a server tool that answers without an account is not locked', () => {
  showRibbon('Analysis');
  expect(toolButton('Travel Time')).not.toHaveAttribute('aria-description');
  fireEvent.click(toolButton('Travel Time'));
  expect(openPanel()).toBe('travelTime');
});
