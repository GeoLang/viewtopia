import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';

vi.mock('../../src/duckdb', () => ({ query: vi.fn(), queryAsGeoJson: vi.fn() }));
vi.mock('../../src/duckdb/importVector', () => ({ importVectorFiles: vi.fn() }));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));
vi.mock('../../src/lib/workerCall', async () => (await import('./local-raster-setup')).workerInThisThread());
vi.mock('../../src/overlay/wasm/projicio_wasm', async (original) =>
  (await import('./local-raster-setup')).projicioWasm(original as never),
);
vi.mock('../../src/features/rasterTools/browser/terrano-wasm/terrano_wasm', async (original) =>
  (await import('./local-raster-setup')).wasmOfFile(
    original as never,
    'src/features/rasterTools/browser/terrano-wasm/terrano_wasm_bg.wasm',
  ),
);
vi.mock('../../src/features/surfaces/browser/surfaces-wasm/nubis_surfaces_wasm', async (original) =>
  (await import('./local-raster-setup')).wasmOfFile(
    original as never,
    'src/features/surfaces/browser/surfaces-wasm/nubis_surfaces_wasm_bg.wasm',
  ),
);

import { runAction } from '../../src/actions';
import { useAuthStore } from '../../src/features/auth/store';
import '../../src/features/rasterTools/browser/toolWorker';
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

const sample = (longitude: number, latitude: number, properties: Record<string, unknown>): GeoJSON.Feature => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [longitude, latitude] },
  properties,
});
const WELLS = Array.from({ length: 60 }, (_, index) =>
  sample(9 + ((index * 37) % 60) / 1000, 47 + ((index * 23) % 59) / 1000, { well: `w${index}`, lead: (index * index) % 31 }),
);
const SAMPLES: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: [...WELLS, sample(9.03, 47.03, { well: 'east', lead: '<0.5' }), sample(9.04, 47.03, { well: 'west', lead: null })],
};
const SENT_POINTS = WELLS.map(({ geometry, properties }) => [...(geometry as GeoJSON.Point).coordinates, properties?.lead]);

const workerScope = self as unknown as {
  onmessage: (event: { data: unknown }) => void;
  postMessage: (reply: unknown) => void;
};

let lastJob = Promise.resolve();

// vitest has no worker, so the code of the workers runs in this thread, one job after the other
class WorkerInThisThread {
  onmessage: (event: { data: unknown }) => void = () => {};
  postMessage(job: unknown) {
    lastJob = lastJob.then(
      () =>
        new Promise((resolve) => {
          workerScope.postMessage = (reply) => {
            this.onmessage({ data: reply });
            resolve();
          };
          workerScope.onmessage({ data: job });
        }),
    );
  }
  terminate() {}
}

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
let role: string;
let sent: unknown[];

function answer(path: string, init?: RequestInit): Response {
  if (path === '/tiles/v1/surfaces') {
    if (refusal) return Response.json({ error: refusal }, { status: 400 });
    const body = JSON.parse(String(init?.body));
    sent.push(body);
    const started = { id: 'result', name: body.name, asset_type: 'imagery', tile_key: 'key', job_id: 'job' };
    return Response.json(started, { status: 202 });
  }
  if (path === '/tiles/v1/users/me') return Response.json({ id: 'ada', role });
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
  role = 'editor';
  sent = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => answer(url, init));
  vi.stubGlobal('Worker', WorkerInThisThread);
  useAuthStore.setState({ token: null, loggedIn: false });
  useOgcLayerStore.setState({ layers: [] });
  useAgentLayerStore.setState({ layers: [{ id: 'wells', name: 'Wells', color: '#000000', geojson: SAMPLES }] });
  forgetRasterOpRun();
});

afterEach(() => vi.unstubAllGlobals());

const signIn = () => useAuthStore.setState({ token: 'jwt-token', loggedIn: true });

async function openPanel() {
  render(
    <MantineProvider env="test">
      <SurfacePanel onClose={() => {}} />
    </MantineProvider>,
  );
  await choose('Layer with points', 'Wells');
}

async function makeSurface() {
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Make the surface' })));
}

it('makes a surface in the browser without an account and shows its error and variogram', async () => {
  await openPanel();
  expect(screen.getByRole('button', { name: 'Make the surface' })).toBeDisabled();
  await act(async () => {
    fireEvent.click(screen.getByRole('combobox', { name: 'Column with the values' }));
  });
  expect(screen.queryByRole('option', { name: 'well', hidden: true })).toBeNull();
  await choose('Column with the values', 'lead');
  expect(screen.getByTestId('surface-left-out')).toHaveTextContent('2 of 62 points have no number');
  await choose('Method', 'Smooth spline');
  expect(screen.getByText(/can go below the lowest value .* can come out negative.* For 3 to 10,000 points\.$/)).toBeInTheDocument();
  await choose('Method', 'Kriging');
  await makeSurface();

  const quality = await screen.findByTestId('surface-quality', {}, { timeout: 20_000 });
  expect(quality).toHaveTextContent('Each point was left out in turn');
  expect(quality).toHaveTextContent(/60 points\..*model, nugget/);
  expect(screen.getByRole('button', { name: 'Download GeoTIFF' })).toBeInTheDocument();
  expect(useOgcLayerStore.getState().layers).toMatchObject([{ name: 'Kriging of lead, Wells', type: 'local-raster' }]);
  expect(sent).toEqual([]);
});

it('names the limit of the browser, and a server takes the run of an editor', async () => {
  await openPanel();
  await choose('Column with the values', 'lead');
  await choose('Method', 'Inverse distance');
  fireEvent.change(screen.getByLabelText('Cell size, m'), { target: { value: '0.5' } });
  const failure = (end: RegExp) => screen.findByText(end, {}, { timeout: 20_000 });
  await makeSurface();
  await failure(/takes too long\. The finest cell size .* in the browser\. Sign in to compute it on the server\.$/);
  expect(screen.getByRole('button', { name: /^Use cells of .* m$/ })).toBeInTheDocument();

  signIn();
  role = 'viewer';
  await makeSurface();
  await failure(/To compute it on the server, your account needs the editor role\.$/);
  expect(sent).toEqual([]);

  role = 'editor';
  await makeSurface();
  const quality = await screen.findByTestId('surface-quality', {}, { timeout: 20_000 });
  const name = 'Inverse distance of lead, Wells';
  expect(sent).toEqual([{ points: SENT_POINTS, method: 'inverse_distance', cell_size: 0.5, name }]);
  expect(quality).toHaveTextContent('Typical error 23.125, mean error -0.5');
  expect(quality).toHaveTextContent('1 more at the same place');
  expect(quality).toHaveTextContent('300 m: 60, 299 pairs');
  expect(useOgcLayerStore.getState().layers).toMatchObject([{ name, type: 'xyz' }]);
});

it('makes a surface from the chat, in the browser or on the server, and answers with its numbers', async () => {
  const inBrowser = await runAction('analysis.surface', { layer: 'wells', column: 'lead', cell_size_m: 50 });
  expect(inBrowser.text).toMatch(/^Drew "Kriging of lead, Wells" from 60 points\. Its cells run from .* left out: /);
  expect(inBrowser.text).toContain('2 of 62 points have no number');
  expect(sent).toEqual([]);

  signIn();
  const onServer = await runAction('analysis.surface', { layer: 'wells', column: 'lead', cell_size_m: 0.5 });
  expect(sent).toEqual([{ points: SENT_POINTS, method: 'kriging', cell_size: 0.5, name: 'Kriging of lead, Wells' }]);
  expect(onServer.text).toContain('left out: 23.125');
});

it('tells the chat which columns have numbers and why a surface is refused', async () => {
  await expect(runAction('analysis.surface', { layer: 'wells', column: 'well' })).rejects.toThrow(
    'Known number columns: lead',
  );
  const tooFine = { layer: 'wells', column: 'lead', cell_size_m: 0.5 };
  await expect(runAction('analysis.surface', tooFine)).rejects.toThrow('Sign in to compute it on the server.');
  signIn();
  refusal = 'The queue of the server is full';
  await expect(runAction('analysis.surface', tooFine)).rejects.toThrow(refusal);
});
