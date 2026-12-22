import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { useAuthStore } from '../../src/features/auth/store';
import { ListingsPanel } from '../../src/features/listings/ListingsPanel';
import { webLink } from '../../src/features/listings/listings';
import { setSharedCamera } from '../../src/hooks/sharedCamera';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { useAppStore } from '../../src/store/app';
import { ATTRIBUTION, LISTING, MAIN_BRANCH, asked, fakePtolemy } from './stubs/fakePtolemy';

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

const drawnLayers = () => useAgentLayerStore.getState().layers.map((layer) => layer.id);
const lastSearch = () => {
  const path = asked.filter((url) => url.includes('/catalog/search?')).at(-1) ?? '';
  return new URL(path, 'http://viewer.test').searchParams;
};

function open() {
  return render(
    <MantineProvider>
      <ListingsPanel onClose={() => {}} />
    </MantineProvider>,
  );
}

beforeEach(() => {
  asked.length = 0;
  vi.stubGlobal('fetch', vi.fn(fakePtolemy));
  useAgentLayerStore.setState({ layers: [] });
  useAppStore.setState({ layers: [] });
  useAuthStore.setState({ token: 'caller-token' });
});

afterEach(() => {
  vi.unstubAllGlobals();
  useAuthStore.setState({ token: null });
});

describe('the Datasets panel', () => {
  it('lists what is published and sends the typed words with the caller token', async () => {
    open();
    expect(await screen.findByText('twin-assets')).toBeInTheDocument();
    expect(screen.getByText('Twin Licence')).toBeInTheDocument();
    expect(screen.getByText('2 features, version 2026-12-22, published 2026-12-22')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search datasets'), { target: { value: 'toronto zoning' } });
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    await waitFor(() => expect(lastSearch().get('q')).toBe('toronto zoning'));
    expect(lastSearch().has('bbox')).toBe(false);

    const [, request] = vi.mocked(fetch).mock.lastCall ?? [];
    expect(new Headers(request?.headers).get('Authorization')).toBe('Bearer caller-token');
  });

  it('wraps a map view past the date line into the longitudes ptolemy reads', async () => {
    setSharedCamera({ longitude: 185, latitude: 0, zoom: 4, pitch: 0, bearing: 0 });
    open();
    fireEvent.click(screen.getByRole('switch', { name: 'Only datasets in this map view' }));

    await waitFor(() => expect(lastSearch().get('bbox')).toBe('173.75,-11.25,-163.75,11.25'));
  });

  it('shows coverage and sample rows for a selection, then draws it with its credit', async () => {
    const { unmount } = open();
    fireEvent.click(await screen.findByText('twin-assets'));

    expect(await screen.findByText(`${MAIN_BRANCH.id}-a`)).toBeInTheDocument();
    expect(asked).toContain(`/api/v1/branches/${MAIN_BRANCH.id}/features?limit=10`);
    expect(useAgentLayerStore.getState().layers[0].geojson.features[0].geometry).toEqual({
      type: 'Polygon',
      coordinates: [[[1, 2], [3, 2], [3, 4], [1, 4], [1, 2]]],
    });

    fireEvent.click(screen.getByRole('button', { name: 'Add to map' }));
    expect(await screen.findByText('Added 2 features.')).toBeInTheDocument();
    expect(useAgentLayerStore.getState().layers.at(-1)).toMatchObject({
      name: 'twin-assets',
      attribution: ATTRIBUTION,
    });

    unmount();
    expect(drawnLayers()).toEqual([`ptolemy-branch-${MAIN_BRANCH.id}`]);
  });

  it('shows a refusal and does not claim that nothing matches', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":"database is down"}', { status: 500 })));
    open();
    expect(await screen.findByText(/database is down/)).toBeInTheDocument();
    expect(screen.queryByTestId('panel-empty')).toBeNull();
  });

  it('links the licence only to a web page', async () => {
    const respondWith = (license_url: string) =>
      vi.stubGlobal('fetch', vi.fn(async (url: string) =>
        url.includes('/catalog/search') ? new Response(JSON.stringify([{ ...LISTING, license_url }])) : fakePtolemy(url),
      ));

    respondWith('javascript:alert(1)');
    const { unmount } = open();
    fireEvent.click(await screen.findByText('twin-assets'));
    await screen.findByTestId('listing-sample');
    expect(screen.queryByRole('link')).toBeNull();
    unmount();

    respondWith(LISTING.license_url);
    open();
    fireEvent.click(await screen.findByText('twin-assets'));
    expect(await screen.findByRole('link', { name: 'Twin Licence' })).toHaveAttribute('href', LISTING.license_url);
  });

  it.each(['data:text/html,x', ' javascript:alert(1)', '//evil.example', 'licence page'])('refuses %s as a link', (url) => {
    expect(webLink(url)).toBeUndefined();
  });
});
