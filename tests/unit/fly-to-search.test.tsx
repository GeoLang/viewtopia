import { beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { FlyToSearch } from '../../src/components/FlyToSearch';
import { useSpaceTimeStore } from '../../src/features/spacetime/store';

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

const flyTo = vi.fn();

const place = (display_name: string, lon: number, lat: number, match_type: string) => ({
  display_name,
  address: {},
  lon,
  lat,
  kind: 'street',
  match_type,
});

function search(query: string, results: unknown[], status = 200) {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ results }, { status })));
  render(
    <MantineProvider>
      <Notifications />
      <FlyToSearch />
    </MantineProvider>,
  );
  const box = screen.getByLabelText('Fly to place');
  fireEvent.change(box, { target: { value: query } });
  fireEvent.keyDown(box, { key: 'Enter' });
}

beforeEach(() => {
  cleanup();
  flyTo.mockReset();
  useSpaceTimeStore.setState({ flyTo });
});

describe('fly to a place', () => {
  it('flies to an exact match', async () => {
    search('yorkdale', [place('Yorkdale, North York', -79.4475, 43.7246, 'exact')]);

    await waitFor(() => expect(flyTo).toHaveBeenCalledWith(-79.4475, 43.7246, 12));
  });

  it('lists the places instead of flying when only the start of a name matches', async () => {
    search('new york', [
      place('New Yorkton Avenue, Markham', -79.317, 43.8819, 'prefix'),
      place('New York Fries, Toronto', -79.3909, 43.6486, 'prefix'),
    ]);

    const second = await screen.findByText('New York Fries, Toronto');
    expect(screen.getByText('New Yorkton Avenue, Markham')).toBeInTheDocument();
    expect(flyTo).not.toHaveBeenCalled();

    fireEvent.click(second);
    expect(flyTo).toHaveBeenCalledExactlyOnceWith(-79.3909, 43.6486, 12);
  });

  it('says the search failed when the geocoder is down', async () => {
    search('yorkdale', [], 502);

    expect(await screen.findByText('Geocoding failed')).toBeInTheDocument();
    expect(screen.getByText('place search answered HTTP 502')).toBeInTheDocument();
    expect(screen.queryByText('Not found')).not.toBeInTheDocument();
  });
});
