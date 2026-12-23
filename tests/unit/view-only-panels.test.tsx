import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { ContextMenu } from '../../src/components/ContextMenu';
import { ToolPanels } from '../../src/components/ToolPanels';
import { ViewerToolbar } from '../../src/components/ViewerToolbar';
import { siteLayer } from '../../src/features/siteRanking/siteRanking';
import { useLiveStore } from '../../src/live/liveStore';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { type ToolPanel, useAppStore } from '../../src/store/app';
import '../../src/plugins/registry';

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

const SCORED_ROWS = [
  { name: 'King West', total_score: 100, rank: 1, population_raw: 9000, population_score: 100, population_weight: 2 },
  { name: 'Junction', total_score: 0, rank: 2, population_raw: 3000, population_score: 0, population_weight: 2 },
];

function showScoredSites() {
  useAgentLayerStore.getState().setLayers([
    siteLayer({
      id: 'site_scores',
      name: 'Site scores',
      geojson: {
        type: 'FeatureCollection',
        features: SCORED_ROWS.map((properties, index) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [-79.4 + index * 0.05, 43.65] },
          properties,
        })),
      },
    }),
  ]);
}

function drawViewer() {
  render(
    <MantineProvider>
      <ViewerToolbar />
      <ToolPanels />
      <ContextMenu />
    </MantineProvider>,
  );
}

describe('the owner of a map', () => {
  beforeEach(() => {
    useAppStore.setState({ activePanel: null });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('[]', { status: 200 })));
  });

  afterEach(() => {
    cleanup();
    useAgentLayerStore.getState().clear();
    vi.unstubAllGlobals();
  });

  it('opens the ranking with its weights and the report from the toolbar', async () => {
    showScoredSites();
    drawViewer();
    fireEvent.click(screen.getByRole('button', { name: 'Site ranking' }));

    expect(await screen.findByRole('button', { name: 'Site report' })).toBeVisible();
    expect(screen.getByRole('slider')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Sites' })).toHaveAttribute('aria-selected', 'true');
  });

  it('has no ranking button before any site is scored', () => {
    drawViewer();
    expect(screen.queryByRole('button', { name: 'Site ranking' })).not.toBeInTheDocument();
  });
});

describe('a guest on a view only map', () => {
  beforeEach(() => {
    useLiveStore.setState({ documentId: 'doc-1', role: 'view', guest: true });
    useAppStore.setState({ activePanel: null });
  });

  afterEach(() => {
    cleanup();
    useAgentLayerStore.getState().clear();
    useAppStore.getState().hideContextMenu();
    useLiveStore.setState({ documentId: null, role: 'edit', guest: false });
  });

  it('reads the ranking and has nothing to change in it', () => {
    showScoredSites();
    drawViewer();
    fireEvent.click(screen.getByRole('button', { name: 'Site ranking' }));

    const panel = screen.getByTestId('site-ranking-panel');
    expect(panel).toHaveTextContent('King West');
    expect(panel).toHaveTextContent('9,000');
    expect(panel.querySelectorAll('input, textarea, [role=slider]')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Site report' })).not.toBeInTheDocument();
  });

  it('sees no ranking button on a map without ranked sites', () => {
    drawViewer();
    expect(screen.queryByRole('button', { name: 'Site ranking' })).not.toBeInTheDocument();
  });

  it.each(['real-estate', 'assets', 'datasetEditor', 'settings', 'toolbox'] as ToolPanel[])(
    'cannot open the %s panel',
    (panel) => {
      showScoredSites();
      useAppStore.setState({ activePanel: panel });
      const { container } = render(
        <MantineProvider>
          <ToolPanels />
        </MantineProvider>,
      );
      expect(container.querySelector('button, input')).toBeNull();
    },
  );

  it('gets no chat, routing or saving from the map menu', () => {
    drawViewer();
    act(() => useAppStore.getState().showContextMenu({ x: 10, y: 10, lat: 43.65, lng: -79.4 }));

    expect(screen.getByText('Measure from here')).toBeInTheDocument();
    expect(screen.queryByText('Ask the chat about this place')).not.toBeInTheDocument();
    expect(screen.queryByText('Route from here')).not.toBeInTheDocument();
    expect(screen.queryByText('Bookmark this view')).not.toBeInTheDocument();
  });
});
