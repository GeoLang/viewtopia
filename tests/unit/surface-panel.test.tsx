import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';

vi.mock('../../src/duckdb', () => ({ query: vi.fn(), queryAsGeoJson: vi.fn() }));
vi.mock('../../src/duckdb/importVector', () => ({ importVectorFiles: vi.fn() }));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

import { runAction } from '../../src/actions';
import { useAuthStore } from '../../src/features/auth/store';
import { forgetRasterOpRun } from '../../src/features/rasterTools/runStore';
import { SurfacePanel } from '../../src/features/surfaces/SurfacePanel';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { useOgcLayerStore } from '../../src/store/ogcLayers';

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

const sample = (longitude: number, properties: Record<string, unknown>): GeoJSON.Feature => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [longitude, 47] },
  properties,
});
const SAMPLES: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    sample(9.1, { well: 'north', lead: 12.5 }),
    sample(9.2, { well: 'south', lead: '80' }),
    sample(9.3, { well: 'east', lead: '<0.5' }),
    sample(9.4, { well: 'west', lead: null }),
  ],
};
const SENT_POINTS = [
  [9.1, 47, 12.5],
  [9.2, 47, 80],
];
const SUMMARY = {
  kind: 'values',
  bands: [{ lowest: 13, highest: 79, mean: 41.5 }],
  surface: {
    points: 2,
    averaged_points: 1,
    leave_one_out: { points: 2, root_mean_square_error: 23.125, mean_error: -0.5 },
    variogram: {
      model: 'spherical',
      nugget: 10,
      sill: 90,
      range: 850,
      lags: [
        { distance: 100, semivariance: 30, pairs: 57 },
        { distance: 300, semivariance: 60, pairs: 299 },
      ],
      line: [
        [0, 10],
        [400, 70],
      ],
    },
  },
};

let refusal: string | null;
let sent: unknown[];

function answer(path: string, init?: RequestInit): Response {
  if (path === '/tiles/v1/surfaces') {
    if (refusal) return Response.json({ error: refusal }, { status: 400 });
    const body = JSON.parse(String(init?.body));
    sent.push(body);
    const started = { id: 'result', name: body.name, asset_type: 'imagery', tile_key: 'key', job_id: 'job' };
    return Response.json(started, { status: 202 });
  }
  if (path === '/tiles/v1/users/me') return Response.json({ id: 'ada', role: 'editor' });
  if (path === '/tiles/v1/jobs/job') return Response.json({ status: 'done', error: null });
  if (path === '/tiles/v1/assets/result/imagery/tilejson.json') {
    return Response.json({ bounds: [9, 46.9, 9.5, 47.1], summary: SUMMARY });
  }
  return new Response(null, { status: 404 });
}

async function choose(label: string, option: string) {
  await act(async () => {
    fireEvent.click(screen.getByRole('combobox', { name: label }));
  });
  const options = within(await screen.findByRole('listbox', { name: label, hidden: true }));
  await act(async () => {
    fireEvent.click(await options.findByRole('option', { name: option, hidden: true }));
  });
}

beforeEach(() => {
  refusal = null;
  sent = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => answer(url, init));
  useAuthStore.setState({ token: 'jwt-token', loggedIn: true });
  useOgcLayerStore.setState({ layers: [] });
  useAgentLayerStore.setState({ layers: [{ id: 'wells', name: 'Wells', color: '#000000', geojson: SAMPLES }] });
  forgetRasterOpRun();
});

afterEach(() => vi.unstubAllGlobals());

it('makes a surface from the numbers of a column and shows its error and variogram', async () => {
  render(
    <MantineProvider env="test">
      <SurfacePanel onClose={() => {}} />
    </MantineProvider>,
  );
  const button = screen.getByRole('button', { name: 'Make the surface' });
  expect(button).toBeDisabled();
  await choose('Layer with points', 'Wells');
  await act(async () => {
    fireEvent.click(screen.getByRole('combobox', { name: 'Column with the values' }));
  });
  expect(screen.queryByRole('option', { name: 'well', hidden: true })).toBeNull();
  await choose('Column with the values', 'lead');
  expect(screen.getByTestId('surface-left-out')).toHaveTextContent('2 of 4 points have no number');
  await choose('Method', 'Smooth spline');
  expect(screen.getByText(/can go below the lowest value .* can come out negative/)).toBeInTheDocument();
  await choose('Method', 'Kriging variance');
  await act(async () => fireEvent.click(button));

  const quality = await screen.findByTestId('surface-quality');
  expect(sent).toEqual([{ points: SENT_POINTS, method: 'kriging_variance', name: 'Kriging variance of lead, Wells' }]);
  expect(quality).toHaveTextContent('Typical error 23.125, mean error -0.5');
  expect(quality).toHaveTextContent('1 more at the same place');
  expect(quality).toHaveTextContent('the spherical model, nugget 10, sill 90, range 850 m');
  expect(quality).toHaveTextContent('300 m: 60, 299 pairs');
  expect(useOgcLayerStore.getState().layers).toMatchObject([{ name: 'Kriging variance of lead, Wells', type: 'xyz' }]);
});

it('makes a surface from the chat and answers with its numbers', async () => {
  const { text } = await runAction('analysis.surface', { layer: 'wells', column: 'lead', cell_size_m: 5 });
  expect(sent).toEqual([{ points: SENT_POINTS, method: 'kriging', cell_size: 5, name: 'Kriging of lead, Wells' }]);
  expect(text).toContain('from 2 points');
  expect(text).toContain('left out: 23.125');
  expect(text).toContain('2 of 4 points have no number');
});

it('tells the chat which columns have numbers and why a surface is refused', async () => {
  await expect(runAction('analysis.surface', { layer: 'wells', column: 'well' })).rejects.toThrow(
    'Known number columns: lead',
  );
  refusal = 'Kriging needs at least 10 points';
  await expect(runAction('analysis.surface', { layer: 'wells', column: 'lead' })).rejects.toThrow(refusal);
  useAuthStore.setState({ token: null, loggedIn: false });
  await expect(runAction('analysis.surface', { layer: 'wells', column: 'lead' })).rejects.toThrow('sign in');
});
