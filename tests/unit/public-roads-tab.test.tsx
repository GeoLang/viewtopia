import '@testing-library/jest-dom/vitest';
import { MantineProvider } from '@mantine/core';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PublicRoadsTab } from '../../src/features/lineNetworks/PublicRoadsTab';
import { useSpaceTimeStore } from '../../src/features/spacetime/store';
import { useAgentLayerStore } from '../../src/store/agentLayers';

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
Element.prototype.scrollIntoView = vi.fn();

const piece = (name: string | null, share_of_trips: number, lon: number) => ({
  name,
  road_class: 'primary',
  share_of_trips,
  distance_m: 100,
  line: [[43, lon], [43, lon + 0.02]],
});
const ANSWERS: Record<string, unknown> = {
  '/api/network/busiest-roads?profile=car': {
    junctions: 900,
    sampled_starts: 128,
    roads: [piece('Bridge', 0.42, -79), piece(null, 0.3, -78), piece('Bridge', 0.2, -77)],
  },
  '/api/network/cut-off-roads?profile=bicycle': {
    main_part_m: 250000,
    part_count: 3,
    service_only_part_count: 40,
    cut_off_m: 900,
    parts: [
      { longest_named_road: 'Island Road', junctions: 4, distance_m: 600, lines: [[[43, -79], [43.02, -79]]] },
      { longest_named_road: null, junctions: 2, distance_m: 200, lines: [[[44, -79], [44.02, -79]]] },
    ],
  },
};

const drawn = () => useAgentLayerStore.getState().layers;
const result = () => screen.getByTestId('public-roads-result');

async function pick(select: string, option: string) {
  fireEvent.click(screen.getByRole('combobox', { name: select }));
  fireEvent.click(await within(await screen.findByRole('listbox', { name: select })).findByText(option));
}

async function calculate() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Calculate' }));
  });
}

beforeEach(() => {
  useAgentLayerStore.setState({ layers: [] });
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(ANSWERS[url]))));
  render(
    <MantineProvider env="test">
      <PublicRoadsTab />
    </MantineProvider>,
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Public roads', () => {
  it('lists each busy road once, at its busiest piece, and shades every piece', async () => {
    await calculate();

    const rows = within(result()).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.textContent)).toEqual(['Bridge42.0 %', 'Unnamed (primary)30.0 %']);
    expect(drawn()[0].geojson.features.map(({ properties }) => properties!.percent_of_trips)).toEqual([20, 30, 42]);
    expect(drawn()[0].symbology).toMatchObject({ field: 'percent_of_trips' });
  });

  it('lists the cut off groups and flies to a clicked one', async () => {
    const flyTo = vi.fn();
    useSpaceTimeStore.setState({ flyTo });
    await pick('Find', 'Roads cut off from the rest');
    await pick('Travel by', 'Bicycle');
    await calculate();

    expect(result()).toHaveTextContent('Main network250.000 km');
    expect(result()).toHaveTextContent('Cut off groups3');
    expect(result()).toHaveTextContent('Groups of service roads only40');
    expect(result()).toHaveTextContent('Length of these groups900.0 m');
    expect(result()).toHaveTextContent('Groups drawn, longest first2');
    fireEvent.click(within(result()).getByText('Island Road'));
    const [longitude, latitude] = flyTo.mock.calls[0];
    expect(longitude).toBeCloseTo(-79, 6);
    expect(latitude).toBeCloseTo(43.01, 6);
  });
});
