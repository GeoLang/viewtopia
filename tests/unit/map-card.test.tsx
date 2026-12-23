import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { MapCard } from '../../src/components/MapCard';
import { useSpaceTimeStore } from '../../src/features/spacetime/store';
import { useAppStore } from '../../src/store/app';

let mapWidth = 1920;
let phone = false;

window.matchMedia = vi.fn().mockImplementation(() => ({
  matches: phone,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
}));
globalThis.ResizeObserver = class {
  constructor(private report: ResizeObserverCallback) {}
  observe() {
    const entry = { contentRect: { width: mapWidth, height: 0 } } as ResizeObserverEntry;
    this.report([entry], this);
  }
  unobserve() {}
  disconnect() {}
};
window.requestAnimationFrame = (callback) => {
  callback(0);
  return 0;
};

const app = () => useAppStore.getState();
const legend = () => screen.queryByTestId('legend-panel');
const renderCard = () =>
  render(
    <MantineProvider>
      <MapCard />
    </MantineProvider>,
  );

describe('the layers and legend card', () => {
  beforeEach(() => {
    mapWidth = 1920;
    phone = false;
    useAppStore.setState({
      activePanel: null,
      chatMode: false,
      mapCard: { tab: 'layers', folded: false },
      mapCardCrowdedOut: false,
    });
    useSpaceTimeStore.getState().closePanel();
  });

  afterEach(cleanup);

  it('opens at the tab a panel call names and leaves the tool panel open', () => {
    renderCard();
    act(() => app().setActivePanel('measure'));
    act(() => app().foldMapCard());
    expect(legend()).not.toBeInTheDocument();

    act(() => app().togglePanel('legend'));

    expect(legend()).toBeInTheDocument();
    expect(app().activePanel).toBe('measure');
  });

  it('stores the fold and the open tab in the browser', () => {
    renderCard();
    fireEvent.click(screen.getByRole('tab', { name: 'Legend' }));
    fireEvent.click(screen.getByLabelText('Fold layers and legend'));

    const stored = JSON.parse(localStorage.getItem('viewtopia-app') ?? '{}');
    expect(stored.state.mapCard).toEqual({ tab: 'legend', folded: true });

    fireEvent.click(screen.getByLabelText('Show layers and legend'));
    expect(legend()).toBeInTheDocument();
  });

  it('shows as its button while a tool panel leaves no width, and opening it closes the panels', () => {
    mapWidth = 684;
    renderCard();
    expect(screen.getByRole('tab', { name: 'Legend' })).toBeInTheDocument();

    act(() => {
      app().setActivePanel('measure');
      useSpaceTimeStore.setState({ panelOpen: true });
    });
    expect(screen.queryByRole('tab', { name: 'Legend' })).not.toBeInTheDocument();
    expect(app().mapCard.folded).toBe(false);

    fireEvent.click(screen.getByLabelText('Show layers and legend'));
    expect(screen.getByRole('tab', { name: 'Legend' })).toBeInTheDocument();
    expect(app().activePanel).toBeNull();
    expect(useSpaceTimeStore.getState().panelOpen).toBe(false);
  });

  it('is a tool panel on a phone, and moves to the card when the window widens', () => {
    phone = true;
    app().setActivePanel('legend');
    expect(app().activePanel).toBe('legend');
    expect(app().mapCard.tab).toBe('layers');

    phone = false;
    renderCard();

    expect(app().activePanel).toBeNull();
    expect(legend()).toBeInTheDocument();
  });
});
