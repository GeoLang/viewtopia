import { describe, it, expect, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { vi } from 'vitest';

import { Header } from '../../src/components/Header';
import { PhoneToolbar } from '../../src/components/PhoneToolbar';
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

const renderRibbon = () =>
  render(
    <MantineProvider>
      <Header />
    </MantineProvider>,
  );

describe('view-only ribbon', () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
    useLiveStore.setState({ documentId: null, role: 'edit' });
    useAppStore.setState({ activePanel: null });
  });

  it('shows every tool group outside a view-role session', () => {
    renderRibbon();
    expect(screen.getByRole('tab', { name: 'Actions' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Data' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Show chat' })).toBeInTheDocument();
    expect(screen.queryByText('View only')).not.toBeInTheDocument();
  });

  it('opens the settings panel from the gear', () => {
    renderRibbon();
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(useAppStore.getState().activePanel).toBe('settings');
  });

  it('collapses to view-safe controls in a view-role session', () => {
    useLiveStore.setState({ documentId: 'doc-1', role: 'view' });
    renderRibbon();
    expect(screen.getByText('View only')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Measure' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Layers' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Legend' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Actions' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Data' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Show chat' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Settings' })).not.toBeInTheDocument();
  });

  it('an edit-role session keeps every tool group', () => {
    useLiveStore.setState({ documentId: 'doc-1', role: 'edit' });
    renderRibbon();
    expect(screen.getByRole('tab', { name: 'Actions' })).toBeInTheDocument();
    expect(screen.queryByText('View only')).not.toBeInTheDocument();
  });

  it('folds, and opens again on the tab that is clicked', () => {
    renderRibbon();
    fireEvent.click(screen.getByRole('button', { name: 'Fold the ribbon' }));
    expect(screen.queryByRole('button', { name: 'Layers' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Data' }));
    expect(screen.getByRole('button', { name: 'STAC Browser' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Layers' })).not.toBeInTheDocument();
  });
});

describe('compact toolbar (phone row)', () => {
  afterEach(() => {
    cleanup();
    useLiveStore.setState({ documentId: null, role: 'edit' });
  });

  const renderCompact = () =>
    render(
      <MantineProvider>
        <PhoneToolbar />
      </MantineProvider>,
    );

  it('folds the labeled menus into one All tools menu', async () => {
    renderCompact();
    expect(screen.queryByRole('button', { name: 'Actions' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Layers')).toBeInTheDocument();
    expect(screen.getByLabelText('Inspect')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('All tools'));
    expect(await screen.findByText('Export PNG')).toBeInTheDocument();
    expect(screen.getByText('Measure')).toBeInTheDocument();
    expect(screen.getByText('Settings')).toBeInTheDocument();
  });

  it('keeps the view-safe icon row in a view-role session', () => {
    useLiveStore.setState({ documentId: 'doc-1', role: 'view' });
    renderCompact();
    expect(screen.getByText('View only')).toBeInTheDocument();
    expect(screen.getByLabelText('Measure')).toBeInTheDocument();
    expect(screen.getByLabelText('Legend')).toBeInTheDocument();
    expect(screen.queryByLabelText('All tools')).not.toBeInTheDocument();
  });
});
