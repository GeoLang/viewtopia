import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { startDeal, addToShortlist } from '../../src/features/deals/deal';
import { useDealStore } from '../../src/features/deals/store';
import { useLiveStore } from '../../src/live/liveStore';
import { siteLayer } from '../../src/features/siteRanking/siteRanking';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { SiteWeightsPanel } from '../../src/plugins/real-estate/SiteWeightsPanel';

// MantineProvider reads the color scheme through matchMedia and the slider
// measures itself, both missing from jsdom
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

const SCORE_SITES_ROWS = [
  { name: 'King West', total_score: 66.7, rank: 1, population_score: 100, population_weight: 2, competition_score: 0, competition_weight: 1 },
  { name: 'Junction', total_score: 33.3, rank: 2, population_score: 0, population_weight: 2, competition_score: 100, competition_weight: 1 },
  { name: 'Leslieville', total_score: 33.3, rank: 3, population_score: 0, population_weight: 2, competition_score: 100, competition_weight: 1 },
];

function showScoreSitesLayer() {
  useAgentLayerStore.getState().setLayers([
    {
      id: 'site_scores',
      name: 'site_scores.gpkg',
      geojson: {
        type: 'FeatureCollection',
        features: SCORE_SITES_ROWS.map((properties, index) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [-79.4 + index * 0.05, 43.65] },
          properties,
        })),
      },
    },
  ]);
}

const siteOrder = () =>
  screen
    .getAllByRole('row')
    .slice(1)
    .map((row) => row.querySelectorAll('td')[1]?.textContent);

const ranksOnTheMap = () =>
  Object.fromEntries(
    useAgentLayerStore
      .getState()
      .layers[0].geojson.features.map((feature) => [feature.properties?.name, feature.properties?.rank]),
  );

describe('SiteWeightsPanel', () => {
  afterEach(() => {
    useAgentLayerStore.getState().clear();
    useDealStore.getState().setDeal(null);
    useLiveStore.setState({ documentId: null });
  });

  it('says how to get a shortlist when no scored layer is on the map', () => {
    render(
      <MantineProvider>
        <SiteWeightsPanel comps={[]} />
      </MantineProvider>,
    );

    expect(screen.getByText(/No scored sites yet/)).toBeInTheDocument();
  });

  it('re-ranks the shortlist as a weight slider moves', () => {
    showScoreSitesLayer();
    render(
      <MantineProvider>
        <SiteWeightsPanel comps={[]} />
      </MantineProvider>,
    );
    expect(siteOrder()).toEqual(['King West', 'Junction', 'Leslieville']);

    const competition = screen.getByRole('slider', { name: 'Competitors within 1 km weight' });
    for (let step = 0; step < 2; step++) fireEvent.keyDown(competition, { key: 'ArrowRight' });

    expect(screen.getByText('Competitors within 1 km, weight 3')).toBeInTheDocument();
    expect(siteOrder()).toEqual(['Junction', 'Leslieville', 'King West']);
    expect(ranksOnTheMap()).toEqual({ Junction: 1, Leslieville: 2, 'King West': 3 });
  });

  it('names a repeated site and the sites left out under the ranking', () => {
    useAgentLayerStore.getState().setLayers([
      siteLayer({
        id: 'site_scores',
        name: 'site_scores.gpkg',
        geojson: {
          type: 'FeatureCollection',
          features: ['King West', 'King & Portland'].map((name, index) => ({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [-79.4, 43.65] },
            properties: { ...SCORE_SITES_ROWS[0], name, rank: index + 1, sites_left_out: '["99999 Yonge St"]' },
          })),
        },
      }),
    ]);
    render(
      <MantineProvider>
        <SiteWeightsPanel comps={[]} />
      </MantineProvider>,
    );

    expect(siteOrder()).toEqual(['King West']);
    expect(screen.getByTestId('site-notes')).toHaveTextContent(
      'King & Portland is at the same place as King West and is counted once.',
    );
    expect(screen.getByTestId('site-notes')).toHaveTextContent('Left out, no location was found for: 99999 Yonge St.');
  });

  it('compares only the deal shortlist when the deal has one', () => {
    showScoreSitesLayer();
    useDealStore.getState().setDeal(
      addToShortlist(startDeal('Toronto grocery'), [
        { featureId: 'parcel-1', label: 'Leslieville' },
        { featureId: 'parcel-2', label: 'King West' },
        { featureId: 'parcel-3', label: 'Liberty Village' },
      ]),
    );
    render(
      <MantineProvider>
        <SiteWeightsPanel comps={[]} />
      </MantineProvider>,
    );

    expect(siteOrder()).toEqual(['King West', 'Leslieville']);
    expect(ranksOnTheMap()).toEqual({ 'King West': 1, Leslieville: 2, Junction: null });
    expect(screen.getByText('Not in site_scores.gpkg: Liberty Village')).toBeInTheDocument();
  });

  it('leaves the layer of a live map as it is until a weight changes', () => {
    showScoreSitesLayer();
    useLiveStore.setState({ documentId: 'doc-1' });
    useDealStore.getState().setDeal(
      addToShortlist(startDeal('Toronto grocery'), [{ featureId: 'parcel-1', label: 'Leslieville' }]),
    );
    const shared = useAgentLayerStore.getState().layers;
    render(
      <MantineProvider>
        <SiteWeightsPanel comps={[]} />
      </MantineProvider>,
    );

    expect(siteOrder()).toEqual(['Leslieville']);
    expect(useAgentLayerStore.getState().layers).toBe(shared);

    fireEvent.keyDown(screen.getByRole('slider', { name: 'Competitors within 1 km weight' }), { key: 'ArrowRight' });
    expect(ranksOnTheMap()).toEqual({ Leslieville: 1, 'King West': null, Junction: null });
  });
});
