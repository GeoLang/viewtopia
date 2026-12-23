import { describe, it, expect, beforeEach, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';

vi.mock('../../src/services/geocode', () => ({
  geocode: vi.fn(),
}));
vi.mock('../../src/services/route', () => ({
  route: vi.fn(),
}));

vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

import { notifications } from '@mantine/notifications';
import { RoutingPanel } from '../../src/components/tools/RoutingPanel';
import { geocode } from '../../src/services/geocode';
import { route } from '../../src/services/route';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { useAppStore } from '../../src/store/app';
import { useFlythroughStore } from '../../src/store/flythrough';
import { useSpaceTimeStore } from '../../src/features/spacetime/store';

window.matchMedia = vi.fn().mockReturnValue({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});
// the step list scrolls in a ScrollArea, which measures itself
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const GEOMETRY: [number, number][] = [
  [10, 45],
  [10.02, 45.01],
];

const type = (placeholder: string, value: string) =>
  fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } });

const NO_FEEDS = { timezone: null, load_error: null, feeds: [] };
const TORONTO_FEEDS = { timezone: 'America/Toronto', load_error: null, feeds: [{ file: 'ttc.zip' }] };

function answerTransit(answers: { feeds: unknown; plan?: object; status?: number }) {
  const fetchMock = vi.fn(async (url: string) => {
    if (url.startsWith('/api/transit/feeds')) return Response.json(answers.feeds);
    if (url.startsWith('/api/transit/plan')) {
      return Response.json({ alerts: [], ...answers.plan }, { status: answers.status ?? 200 });
    }
    throw new Error(`unexpected request to ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const renderPanel = () =>
  render(
    <MantineProvider>
      <RoutingPanel onClose={() => {}} />
    </MantineProvider>,
  );

async function findRoute() {
  renderPanel();
  type('Origin (address or place)', 'here');
  type('Destination', 'there');
  fireEvent.click(screen.getByRole('button', { name: 'Find Route' }));
  await screen.findByRole('button', { name: 'Fly This Route' });
  // react runs the effect that adds the layer after the button is in the page
  await waitFor(() => expect(routeLines()).not.toEqual([]));
}

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  answerTransit({ feeds: NO_FEEDS });
  useAgentLayerStore.getState().clear();
  useAppStore.setState({ activePanel: 'routing' });
  useFlythroughStore.setState({ routeGeometry: null });
  vi.mocked(geocode).mockResolvedValue([{ lat: 45, lng: 10, label: 'x', type: 'place', matchType: 'exact' }]);
  vi.mocked(route).mockResolvedValue({
    distance: 2000,
    duration: 300,
    geometry: GEOMETRY,
    steps: [],
    source: 'itinera',
  });
});

const routeLines = () =>
  useAgentLayerStore
    .getState()
    .layers.flatMap((layer) => layer.geojson.features.map((feature) => feature.geometry));

describe('RoutingPanel', () => {
  it('draws the route on the map until the panel closes', async () => {
    await findRoute();
    expect(routeLines()).toEqual([{ type: 'LineString', coordinates: GEOMETRY }]);

    cleanup();
    expect(routeLines()).toEqual([]);
  });

  it('leaves the route of another member of a live map alone', async () => {
    await findRoute();
    const [theirs] = useAgentLayerStore.getState().layers;
    cleanup();
    useAgentLayerStore.getState().addLayer(theirs);

    await findRoute();
    expect(useAgentLayerStore.getState().layers).toHaveLength(2);

    cleanup();
    expect(useAgentLayerStore.getState().layers).toEqual([theirs]);
  });

  it('takes the last route off the map when the next search finds none', async () => {
    await findRoute();
    vi.mocked(route).mockResolvedValue(null);

    fireEvent.click(screen.getByRole('button', { name: 'Find Route' }));

    await waitFor(() => expect(routeLines()).toEqual([]));
  });

  it('asks which place is meant when a name has no exact match, then routes from the chosen one', async () => {
    const destination = { lat: 45.01, lng: 10.02, label: 'there', type: 'place', matchType: 'exact' as const };
    const second = { lat: 43.65, lng: -79.39, label: 'New York Fries', type: 'poi', matchType: 'prefix' as const };
    vi.mocked(geocode).mockImplementation(async (query) =>
      query === 'there'
        ? [destination]
        : [{ lat: 43.88, lng: -79.32, label: 'New Yorkton Avenue', type: 'street', matchType: 'prefix' }, second],
    );
    renderPanel();
    type('Origin (address or place)', 'new york');
    type('Destination', 'there');
    fireEvent.click(screen.getByRole('button', { name: 'Find Route' }));

    fireEvent.click(await screen.findByText('New York Fries'));
    expect(route).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Find Route' }));
    await waitFor(() => expect(route).toHaveBeenCalledExactlyOnceWith(second, destination));
  });

  it('hands the route to the flythrough panel and opens it', async () => {
    await findRoute();

    fireEvent.click(screen.getByRole('button', { name: 'Fly This Route' }));

    await waitFor(() => expect(useAppStore.getState().activePanel).toBe('flythrough'));
    expect(useFlythroughStore.getState().routeGeometry).toEqual(GEOMETRY);
  });

  it('offers the flight only once there is a route', () => {
    render(
      <MantineProvider>
        <RoutingPanel onClose={() => {}} />
      </MantineProvider>,
    );

    expect(screen.queryByRole('button', { name: 'Fly This Route' })).toBeNull();
  });

  it('lists each step, and flies to one that has a location', async () => {
    vi.mocked(route).mockResolvedValue({
      distance: 1700,
      duration: 300,
      geometry: GEOMETRY,
      steps: [
        { instruction: 'Head out on Via Roma', distance: 200, location: null },
        { instruction: 'Turn left onto Corso Italia', distance: 1500, location: [10.01, 45.005] },
      ],
      source: 'itinera',
    });

    await findRoute();

    const directions = screen.getByRole('list', { name: 'Directions' });
    expect(within(directions).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Head out on Via Roma 200 m',
      'Turn left onto Corso Italia 1.5 km',
    ]);
    expect(within(directions).queryByRole('button', { name: 'Head out on Via Roma' })).toBeNull();

    fireEvent.click(within(directions).getByRole('button', { name: 'Turn left onto Corso Italia' }));
    expect(useSpaceTimeStore.getState().flyToTarget).toMatchObject({ lng: 10.01, lat: 45.005 });
  });

  it('shows no directions for a route that came without steps', async () => {
    vi.mocked(route).mockResolvedValue({
      distance: 3100,
      duration: 420,
      geometry: GEOMETRY,
      steps: [],
      source: 'osrm',
    });

    await findRoute();

    expect(screen.queryByRole('list', { name: 'Directions' })).toBeNull();
  });
});

const stop = (name: string | null, lon: number) => ({ name, lat: 43.65, lon });

const ride = (route: string, color: string | null, departure: string, arrival: string) => ({
  kind: 'ride',
  departure,
  arrival,
  route: { short_name: route, long_name: 'Line', type: 3, color, agency: 'TTC' },
  headsign: `${route} eastbound`,
  headway_s: null,
  live: false,
  alerts: [] as unknown[],
  from: { ...stop('First St', -79.4), pickup_type: 0 },
  to: { ...stop('Last St', -79.3), drop_off_type: 0 },
  stops_between: [stop('Middle St', -79.35)],
  geometry: [
    [43.65, -79.4],
    [43.66, -79.3],
  ],
});

const FASTEST = {
  departure: '2026-12-22T21:17:43-05:00',
  arrival: '2026-12-22T22:27:22-05:00',
  duration_s: 4179,
  rides: 2,
  walk_s: 180,
  legs: [
    ride('929', 'DA251D', '2026-12-22T21:22:23-05:00', '2026-12-22T21:32:55-05:00'),
    {
      kind: 'walk',
      departure: '2026-12-22T21:32:55-05:00',
      arrival: '2026-12-22T21:35:26-05:00',
      distance_m: 210,
      from: stop('Last St', -79.3),
      to: stop('Warden Station', -79.29),
      geometry: [
        [43.66, -79.3],
        [43.66, -79.29],
      ],
    },
    ride('16', null, '2026-12-22T22:17:09-05:00', '2026-12-22T22:23:46-05:00'),
  ],
};
const TWENTY_MINUTES_LATER = {
  departure: '2026-12-22T21:40:00-05:00',
  arrival: '2026-12-22T22:47:22-05:00',
  duration_s: 4042,
  rides: 1,
  walk_s: 0,
  legs: [ride('300', '0054A6', '2026-12-22T21:40:00-05:00', '2026-12-22T22:47:22-05:00')],
};
const HOURS_LATER = {
  ...TWENTY_MINUTES_LATER,
  departure: '2026-12-22T21:17:43-05:00',
  arrival: '2026-12-23T02:42:49-05:00',
  duration_s: 19506,
};

const alert = (header: string, url: string) => ({
  header: [{ language: 'en', text: header }],
  description: [{ language: 'en', text: `${header} until Friday` }],
  url: [{ language: 'en', text: url }],
});

async function planTrip() {
  renderPanel();
  fireEvent.click(await screen.findByRole('radio', { name: 'Transit' }));
  type('Origin (address or place)', 'here');
  type('Destination', 'there');
  fireEvent.change(await screen.findByLabelText('Leave at (America/Toronto)'), {
    target: { value: '2026-12-22T21:16' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Find Route' }));
}

const strokes = () =>
  useAgentLayerStore
    .getState()
    .layers.flatMap((layer) => layer.geojson.features.map((f) => f.properties?.stroke));

describe('RoutingPanel transit', () => {
  it('offers only driving without a feed', async () => {
    const fetchMock = answerTransit({ feeds: NO_FEEDS });
    renderPanel();

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await Promise.resolve();
    expect(screen.queryByRole('radio', { name: 'Transit' })).toBeNull();
  });

  it('draws the chosen trip in its route colours until the panel closes', async () => {
    const fetchMock = answerTransit({
      feeds: TORONTO_FEEDS,
      plan: { journeys: [FASTEST, TWENTY_MINUTES_LATER] },
    });
    await planTrip();

    const second = await screen.findByRole('button', { name: /21:40 to 22:47, 67 min, no change/ });
    expect(screen.getByRole('button', { name: /21:17 to 22:27, 70 min, 1 change/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await waitFor(() => expect(strokes()).toEqual(['#DA251D', '#868e96', '#7950f2']));
    expect(routeLines()[0]).toEqual({
      type: 'LineString',
      coordinates: [
        [-79.4, 43.65],
        [-79.3, 43.66],
      ],
    });
    const legs = within(screen.getByRole('list', { name: 'Trip legs' })).getAllByRole('listitem');
    expect(legs[0]).toHaveTextContent(
      '929 Line from First St to Last St, 21:22 to 21:32, 2 stops',
    );
    expect(legs[1]).toHaveTextContent('Walk 210 m to Warden Station, 21:32 to 21:35');
    expect(screen.getByText('Timetable: TTC')).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => url)).toContain(
      '/api/transit/plan?from=45%2C10&to=45%2C10&departure=2026-12-22T21%3A16',
    );

    fireEvent.click(second);
    await waitFor(() => expect(strokes()).toEqual(['#0054A6']));

    fireEvent.click(screen.getByRole('radio', { name: 'Drive' }));
    await waitFor(() => expect(strokes()).toEqual([]));

    fireEvent.click(screen.getByRole('radio', { name: 'Transit' }));
    await waitFor(() => expect(strokes()).toEqual(['#0054A6']));
    cleanup();
    expect(strokes()).toEqual([]);
  });

  it('marks a live ride and shows its alerts, with a link only to a web page', async () => {
    const [scheduled, walk, second] = FASTEST.legs;
    const live = {
      ...second,
      live: true,
      alerts: [alert('Detour', 'https://ttc.ca/detour'), alert('Elevator closed', 'javascript:alert(1)')],
    };
    answerTransit({
      feeds: TORONTO_FEEDS,
      plan: { journeys: [{ ...FASTEST, legs: [scheduled, walk, live] }] },
    });
    await planTrip();

    const legs = within(await screen.findByRole('list', { name: 'Trip legs' })).getAllByRole('listitem');
    expect(within(legs[0]).queryByText('Live')).toBeNull();
    expect(within(legs[0]).queryByRole('note')).toBeNull();
    expect(within(legs[2]).getByText('Live')).toBeInTheDocument();
    const [detour, elevator] = within(legs[2]).getAllByRole('note');
    expect(detour).toHaveTextContent('Detour until Friday');
    expect(within(detour).getByRole('link')).toHaveAttribute('href', 'https://ttc.ca/detour');
    expect(elevator).toHaveTextContent('Elevator closed until Friday');
    expect(within(elevator).queryByRole('link')).toBeNull();
  });

  it('shows the alerts of a whole agency once above the trips', async () => {
    const strike = alert('Strike', 'https://ttc.ca/strike');
    const french = { language: 'fr', text: 'Grève' };
    answerTransit({
      feeds: TORONTO_FEEDS,
      plan: {
        journeys: [FASTEST, TWENTY_MINUTES_LATER],
        alerts: [{ ...strike, header: [french, ...strike.header] }, alert('Storm', 'javascript:alert(1)')],
      },
    });
    await planTrip();

    const firstTrip = await screen.findByRole('button', { name: /21:17 to 22:27/ });
    const [shownStrike, storm, ...others] = screen.getAllByRole('note');
    expect(others).toEqual([]);
    expect(shownStrike).toHaveTextContent('StrikeStrike until Friday');
    expect(within(shownStrike).getByRole('link')).toHaveAttribute('href', 'https://ttc.ca/strike');
    expect(within(storm).queryByRole('link')).toBeNull();
    expect(storm.compareDocumentPosition(firstTrip)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('shows the alerts of a whole agency and the reason when no trip is found', async () => {
    answerTransit({
      feeds: TORONTO_FEEDS,
      plan: {
        error: 'no trip found in the 24 hours after the departure',
        alerts: [alert('Strike', 'https://ttc.ca/strike')],
      },
      status: 404,
    });
    await planTrip();

    expect(await screen.findByRole('note')).toHaveTextContent('Strike until Friday');
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'no trip found in the 24 hours after the departure' }),
    );
    expect(screen.queryByRole('button', { name: /Later departures/ })).toBeNull();
    expect(route).not.toHaveBeenCalled();
  });

  it('plans for a wheelchair and says what is left out', async () => {
    const fetchMock = answerTransit({
      feeds: TORONTO_FEEDS,
      plan: {
        journeys: [FASTEST],
        left_out_for_wheelchair: {
          trips_without_information: 1,
          stops_without_information: 5,
          entrances_without_information: 0,
          accessible_stops_without_step_free_way: 70,
        },
      },
    });
    await planTrip();
    await screen.findByRole('button', { name: /21:17 to 22:27/ });
    expect(fetchMock.mock.calls.at(-1)?.[0]).not.toContain('wheelchair');

    fireEvent.click(screen.getByRole('switch', { name: 'Wheelchair' }));
    fireEvent.click(screen.getByRole('button', { name: 'Find Route' }));

    await waitFor(() => expect(fetchMock.mock.calls.at(-1)?.[0]).toContain('&wheelchair=true'));
    expect(
      await screen.findByText('Left out, accessibility unknown: 1 trip, 5 stops'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Accessible stops without a listed step-free way: 70'),
    ).toBeInTheDocument();
  });

  it('leaves out a trip that arrives hours after the first one and says so', async () => {
    answerTransit({ feeds: TORONTO_FEEDS, plan: { journeys: [FASTEST, HOURS_LATER] } });
    await planTrip();

    await screen.findByText('1 trip left out, arriving over an hour later');
    expect(screen.queryByRole('button', { name: /02:42/ })).toBeNull();
  });

  it('adds later departures and keeps the chosen trip', async () => {
    const answers = { feeds: TORONTO_FEEDS, plan: { journeys: [FASTEST] } };
    const fetchMock = answerTransit(answers);
    await planTrip();
    const later = await screen.findByRole('button', { name: 'Later departures, from 21:16' });

    answers.plan = { journeys: [TWENTY_MINUTES_LATER] };
    fireEvent.click(later);

    await screen.findByRole('button', { name: /21:40 to 22:47/ });
    expect(screen.getByRole('button', { name: /21:17 to 22:27/ })).toHaveAttribute('aria-pressed', 'true');
    expect(fetchMock.mock.calls.at(-1)?.[0]).toContain('departure=2026-12-22T21%3A16&window_minutes=60');
    expect(screen.getByRole('button', { name: 'Later departures, from 22:16' })).toBeInTheDocument();
  });

  it('plans to arrive by a time, latest departure first', async () => {
    const leavingHoursEarlier = {
      ...TWENTY_MINUTES_LATER,
      departure: '2026-12-22T18:00:00-05:00',
      arrival: '2026-12-22T19:00:00-05:00',
    };
    const fetchMock = answerTransit({
      feeds: TORONTO_FEEDS,
      plan: { journeys: [FASTEST, leavingHoursEarlier] },
    });
    renderPanel();
    fireEvent.click(await screen.findByRole('radio', { name: 'Transit' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Arrive by' }));
    type('Origin (address or place)', 'here');
    type('Destination', 'there');
    fireEvent.change(screen.getByLabelText('Arrive by (America/Toronto)'), {
      target: { value: '2026-12-22T22:30' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Find Route' }));

    await screen.findByText('1 trip left out, leaving over an hour earlier');
    expect(screen.getByRole('button', { name: /21:17 to 22:27/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /18:00/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Later departures/ })).toBeNull();
    const planned = fetchMock.mock.calls.at(-1)?.[0];
    expect(planned).toContain('arrival=2026-12-22T22%3A30');
    expect(planned).not.toContain('departure=');
  });

  it('never asks for a driving route when a trip is not found', async () => {
    const fetchMock = answerTransit({
      feeds: TORONTO_FEEDS,
      plan: { error: 'no service on 2026-12-22' },
      status: 400,
    });
    await planTrip();

    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => url.startsWith('/api/transit/plan'))).toBe(true),
    );
    await waitFor(() =>
      expect(notifications.show).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'no service on 2026-12-22' }),
      ),
    );
    expect(route).not.toHaveBeenCalled();
    expect(strokes()).toEqual([]);
  });

  it('shows why the feeds did not load, and asks again when Transit is chosen', async () => {
    const problem = 'broken.zip: trips.txt is missing';
    answerTransit({ feeds: { timezone: null, load_error: problem, feeds: [] } });
    renderPanel();
    const transit = await screen.findByRole('radio', { name: 'Transit' });

    fireEvent.click(transit);
    expect(await screen.findByText(problem)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Find Route' })).toBeDisabled();

    fireEvent.click(screen.getByRole('radio', { name: 'Drive' }));
    answerTransit({ feeds: TORONTO_FEEDS });
    fireEvent.click(transit);
    expect(await screen.findByLabelText('Leave at (America/Toronto)')).toBeInTheDocument();
    expect(screen.queryByText(problem)).toBeNull();
  });
});
