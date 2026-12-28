import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';

vi.mock('../../src/duckdb', () => ({ query: vi.fn(), queryAsGeoJson: vi.fn() }));
vi.mock('../../src/duckdb/importVector', () => ({ importVectorFiles: vi.fn() }));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));
vi.mock('../../src/lib/viewBounds', () => ({
  getViewBounds: () => ({ west: 7.6, south: 46.6, east: 7.7, north: 46.7, centerLng: 7.65, centerLat: 46.65 }),
}));

import { useAuthStore } from '../../src/features/auth/store';
import { forgetRasterOpRun } from '../../src/features/rasterTools/runStore';
import { lastWholeMonth, oneYearEarlier } from '../../src/features/satelliteImages/periods';
import { SatelliteImagesPanel } from '../../src/features/satelliteImages/SatelliteImagesPanel';
import { useOgcLayerStore } from '../../src/store/ogcLayers';
import served from './fixtures/image-periods.json';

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

const ofPeriod = (period: string[], days: string[]) => ({
  period,
  found: 5,
  too_cloudy: 2,
  used: 2,
  days,
  fewest_per_cell: 0,
  most_per_cell: 2,
  square_metres_without_image: 40_000,
});
const SUMMARY = {
  kind: 'values',
  bands: [{ lowest: -0.6, highest: 0.1, mean: -0.2 }],
  images: [
    ofPeriod(['2026-09-01', '2026-09-30'], ['2026-09-10', '2026-09-20']),
    ofPeriod(['2026-06-01', '2026-06-30'], ['2026-06-10', '2026-06-20']),
  ],
  change: { least_change: 0.27, fell_square_metres: 1_200_000, rose_square_metres: 0 },
  credit: 'Contains modified Copernicus Sentinel data',
};

let choices: unknown;
let role: string;
let sent: Record<string, unknown>[];
let jobs: { status: string; progress: number; error: string | null }[];

function answer(path: string, init?: RequestInit): Response {
  if (path === '/tiles/v1/image-periods' && init?.method === 'POST') {
    sent.push(JSON.parse(String(init.body)));
    const started = {
      id: 'result',
      name: 'Burned land',
      asset_type: 'imagery',
      tile_key: 'key',
      job_id: 'job',
      download_bytes: 90_000_000,
    };
    return Response.json(started, { status: 202 });
  }
  if (path === '/tiles/v1/image-periods') return Response.json(choices);
  if (path === '/tiles/v1/users/me') return Response.json({ id: 'ada', role });
  if (path === '/tiles/v1/jobs/job') return Response.json(jobs.length > 1 ? jobs.shift() : jobs[0]);
  if (path === '/tiles/v1/assets/result/imagery/tilejson.json') {
    return Response.json({ bounds: [7.6, 46.6, 7.7, 46.7], summary: SUMMARY });
  }
  return Response.json({}, { status: 404 });
}

beforeEach(() => {
  choices = served;
  role = 'editor';
  sent = [];
  jobs = [{ status: 'done', progress: 1, error: null }];
  forgetRasterOpRun();
  useOgcLayerStore.setState({ layers: [] });
  useAuthStore.setState({ token: 'token' });
  vi.stubGlobal('fetch', vi.fn(async (path: string, init?: RequestInit) => answer(path, init)));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function openPanel() {
  render(
    <MantineProvider>
      <SatelliteImagesPanel onClose={() => {}} />
    </MantineProvider>,
  );
  await screen.findByText(/Satellite images/);
}

async function pick(label: string, option: string) {
  await act(async () => fireEvent.click(await screen.findByRole('textbox', { name: label })));
  await act(async () => fireEvent.click(await screen.findByRole('option', { name: option })));
}

const setDay = (label: string, day: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: day } });
const run = () => act(async () => fireEvent.click(screen.getByRole('button', { name: 'Run for the current view' })));

it('sends both periods with the change of the burn index and shows the areas and the images', async () => {
  jobs = [
    { status: 'running', progress: 0.4, error: null },
    { status: 'done', progress: 1, error: null },
  ];
  await openPanel();
  await pick('Show', 'Burned land (NBR)');
  setDay('Images from', '2026-09-01');
  setDay('Images to', '2026-09-30');
  fireEvent.click(screen.getByLabelText('Subtract an earlier period'));
  setDay('Earlier from', '2026-06-01');
  setDay('Earlier to', '2026-06-30');
  await run();

  expect(sent).toEqual([
    {
      collection: 'sentinel-2',
      measure: 'nbr',
      statistic: 'median',
      period: ['2026-09-01', '2026-09-30'],
      compare_with: ['2026-06-01', '2026-06-30'],
      least_change: 0.27,
      region: [7.6, 46.6, 7.7, 46.7],
      most_cloud_percent: 60,
    },
  ]);
  expect(await screen.findByText('Downloading images, 40 %')).toBeInTheDocument();
  const summary = await screen.findByTestId('image-summary', {}, { timeout: 5000 });
  expect(summary).toHaveTextContent('Fell by 0.27 or more');
  expect(summary).toHaveTextContent(
    '2026-09-01 to 2026-09-30: 2 images used, not used: 2 with too much cloud, 1 without a clear cell here.',
  );
  expect(summary).toHaveTextContent('had none and is left empty');
  expect(useOgcLayerStore.getState().layers).toHaveLength(1);
});

it('offers ground temperature with Landsat only and keeps to the measures of the images', async () => {
  await openPanel();
  await act(async () => fireEvent.click(await screen.findByRole('textbox', { name: 'Show' })));
  expect(screen.queryByRole('option', { name: 'Ground temperature' })).toBeNull();
  await act(async () => fireEvent.click(screen.getByRole('option', { name: 'Open water (NDWI)' })));
  await pick('Images', served.collections[1].title);
  await pick('Show', 'Ground temperature');
  await pick('Images', served.collections[0].title);
  expect(screen.getByRole('textbox', { name: 'Show' })).toHaveValue('Vegetation (NDVI)');
});

it('says what is wrong with the days and the cell size before a run', async () => {
  await openPanel();
  await screen.findByRole('textbox', { name: 'Show' });
  const button = screen.getByRole('button', { name: 'Run for the current view' });
  expect(button).toBeEnabled();
  setDay('Images from', '2026-09-30');
  setDay('Images to', '2026-09-01');
  expect(screen.getByTestId('satellite-images-missing')).toHaveTextContent('has to end after it starts');
  setDay('Images from', '2026-08-01');
  fireEvent.click(screen.getByLabelText('Subtract an earlier period'));
  setDay('Earlier from', '2026-08-15');
  setDay('Earlier to', '2026-08-20');
  expect(screen.getByTestId('satellite-images-missing')).toHaveTextContent('has to start before');
  setDay('Earlier from', '2026-07-01');
  fireEvent.change(screen.getByLabelText('Cell size, m'), { target: { value: '5' } });
  expect(screen.getByTestId('satellite-images-missing')).toHaveTextContent('10 m');
  expect(button).toBeDisabled();
});

it('tells a viewer which role is needed', async () => {
  role = 'viewer';
  await openPanel();
  expect(await screen.findByText(/needs the editor role/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Run for the current view' })).toBeDisabled();
});

it('names what is missing on a server without collections', async () => {
  choices = { ...served, collections: [] };
  await openPanel();
  await waitFor(() => expect(screen.getByText(/has no satellite images set up/)).toBeInTheDocument());
});

it('starts with the last whole month, and a year earlier is the same month', () => {
  expect(lastWholeMonth(new Date('2026-03-31T12:00:00Z'))).toEqual(['2026-02-01', '2026-02-28']);
  expect(lastWholeMonth(new Date('2026-01-05T12:00:00Z'))).toEqual(['2025-12-01', '2025-12-31']);
  expect(oneYearEarlier(['2024-02-01', '2024-02-29'])).toEqual(['2023-02-01', '2023-02-28']);
});
