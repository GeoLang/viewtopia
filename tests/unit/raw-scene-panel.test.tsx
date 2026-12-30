import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';

vi.mock('../../src/duckdb', () => ({ query: vi.fn(), queryAsGeoJson: vi.fn() }));
vi.mock('../../src/duckdb/importVector', () => ({ importVectorFiles: vi.fn() }));

import { useAuthStore } from '../../src/features/auth/store';
import { forgetRasterOpRun } from '../../src/features/rasterTools/runStore';
import { RawScenePanel } from '../../src/features/rawScenes/RawScenePanel';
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

const image = (name: string, bands: number, cellSize: number, polarisations: string[] | null = null) => ({
  name,
  columns: 5039,
  rows: 5555,
  bands,
  polarisations,
  cell_size: cellSize,
  bounds: [4.8, 43.4, 5, 43.6],
});
const SCENE = {
  id: 'scene-1',
  name: 'order.zip',
  deleted_at: '2026-12-30T00:00:00Z',
  images: [image('P/DIM_P.XML', 1, 0.5012), image('MS/DIM_MS.XML', 4, 2.0049)],
  unusable: ['ORT/DIM_ORT.XML is a PHR_ORTHO product'],
};
const RADAR = {
  ...SCENE,
  name: 'S1A_IW_GRDH.SAFE.zip',
  images: [
    image('S1A.SAFE/VV+VH', 2, 20, ['VV', 'VH']),
    image('S1A.SAFE/VV', 1, 10, ['VV']),
    image('S1A.SAFE/VH', 1, 10, ['VH']),
  ],
  unusable: [],
};
const NO_DATUM = 'the terrain cannot be used: choose sea level or the ellipsoid';

let sent: Record<string, unknown>[];
let deleted: string[];
let uploads: string[][];
let uploadRefusal: string | null;
let uploaded: object;
let polarisations: string[] | null;

function answer(path: string, init?: RequestInit): Response {
  if (path === '/tiles/v1/users/me') return Response.json({ id: 'ada', role: 'editor' });
  if (path === '/tiles/v1/scenes') return Response.json({ scenes: [] });
  if (path === '/tiles/v1/assets') {
    return Response.json([
      { id: 'lidar', name: 'Lidar ground', asset_type: 'terrain', status: 'ready' },
      { id: 'bridge', name: 'Bridge', asset_type: 'model', status: 'ready' },
    ]);
  }
  if (path === '/tiles/v1/scenes/scene-1' && init?.method === 'DELETE') {
    deleted.push('scene-1');
    return new Response(null, { status: 204 });
  }
  if (path === '/tiles/v1/scenes/scene-1/orthorectify') {
    const body = JSON.parse(String(init?.body));
    sent.push(body);
    if (body.terrain !== 'terrain' && !body.heights_above) return Response.json({ error: NO_DATUM }, { status: 400 });
    const started = { id: 'result', name: body.name, asset_type: 'imagery', tile_key: 'key', job_id: 'job' };
    return Response.json(started, { status: 202 });
  }
  if (path === '/tiles/v1/jobs/job') return Response.json({ status: 'done', error: null });
  if (path === '/tiles/v1/assets/result/imagery/tilejson.json') {
    const summary = { kind: 'scene', cell_size: 2, columns: 5600, rows: 6100, share_of_scene: 0.52, polarisations };
    return Response.json({ bounds: [4.8, 43.4, 5, 43.6], summary });
  }
  return new Response(null, { status: 404 });
}

class UploadRequest {
  upload: { onprogress?: (event: unknown) => void } = {};
  status = 0;
  responseText = '';
  onload = () => {};
  open(_method: string, path: string) {
    expect(path).toBe('/tiles/v1/scenes');
  }
  setRequestHeader() {}
  send(form: FormData) {
    uploads.push(form.getAll('file').map((file) => (file as File).name));
    this.status = uploadRefusal ? 400 : 201;
    this.responseText = JSON.stringify(uploadRefusal ? { error: uploadRefusal } : uploaded);
    queueMicrotask(() => this.onload());
  }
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

async function upload(...names: string[]) {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error('no file input');
  await act(async () => {
    fireEvent.change(input, { target: { files: names.map((name) => new File(['x'], name)) } });
  });
}

const run = () => act(async () => fireEvent.click(screen.getByRole('button', { name: 'Set it onto the terrain' })));

beforeEach(() => {
  sent = [];
  deleted = [];
  uploads = [];
  uploadRefusal = null;
  uploaded = SCENE;
  polarisations = null;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => answer(url, init));
  vi.stubGlobal('XMLHttpRequest', UploadRequest);
  useAuthStore.setState({ token: 'jwt-token', loggedIn: true });
  useOgcLayerStore.setState({ layers: [] });
  forgetRasterOpRun();
  render(
    <MantineProvider env="test">
      <RawScenePanel onClose={() => {}} />
    </MantineProvider>,
  );
});

afterEach(() => vi.unstubAllGlobals());

it('uploads a delivery, takes its colour image and draws it from the terrain of the server', async () => {
  expect(screen.queryByRole('button', { name: 'Set it onto the terrain' })).toBeNull();
  await upload('order.zip');
  expect(uploads).toEqual([['order.zip']]);
  expect(await screen.findByTestId('raw-scene-unusable')).toHaveTextContent('is a PHR_ORTHO product');
  expect(screen.getByRole('combobox', { name: 'Image' })).toHaveValue('Colour, 4 bands, 2 m');
  await run();

  expect(await screen.findByTestId('raster-tools-summary')).toHaveTextContent(
    '5,600 x 6,100 cells of 2 m. The terrain covers 52 % of the scene',
  );
  expect(sent).toEqual([{ image: 'MS/DIM_MS.XML', terrain: 'terrain', name: 'order, Colour, 4 bands, 2 m' }]);
  expect(useOgcLayerStore.getState().layers).toMatchObject([{ name: 'order, Colour, 4 bands, 2 m', type: 'xyz' }]);
});

it('offers a radar product with both polarisations or one, and says which band is which', async () => {
  uploaded = RADAR;
  polarisations = ['VV', 'VH'];
  await upload('S1A_IW_GRDH.SAFE.zip');
  expect(await screen.findByRole('combobox', { name: 'Image' })).toHaveValue('Radar VV and VH, 20 m');
  await run();
  expect(await screen.findByTestId('raster-tools-summary')).toHaveTextContent(
    'Radar echo in dB: band 1 is VV, band 2 is VH.',
  );
  await choose('Image', 'Radar VH, 10 m');
  await run();
  expect(sent).toEqual([
    { image: 'S1A.SAFE/VV+VH', terrain: 'terrain', name: 'Radar VV and VH, 20 m, S1A_IW_GRDH' },
    { image: 'S1A.SAFE/VH', terrain: 'terrain', name: 'Radar VH, 10 m, S1A_IW_GRDH' },
  ]);
});

it('asks what the heights of a terrain of the user are when its file does not say', async () => {
  await upload('photo.tif', 'photo.RPB');
  expect(uploads).toEqual([['photo.tif', 'photo.RPB']]);
  await choose('Image', 'Black and white, 0.5 m');
  await choose('Terrain', 'Lidar ground');
  expect(screen.queryByRole('option', { name: 'Bridge', hidden: true })).toBeNull();
  await run();
  expect(await screen.findByRole('alert')).toHaveTextContent(NO_DATUM);
  await choose('Its heights are', 'Feet above sea level');
  await run();
  const request = { image: 'P/DIM_P.XML', terrain: { asset: 'lidar' }, name: 'order, Black and white, 0.5 m' };
  expect(sent).toEqual([request, { ...request, heights_above: 'mean_sea_level', metres_per_height_unit: 0.3048 }]);
});

it('shows why an upload is refused, and deletes a scene', async () => {
  uploadRefusal = 'the upload has no scene';
  await upload('holiday.zip');
  expect((await screen.findByRole('alert')).textContent).toBe('the upload has no scene');
  uploadRefusal = null;
  await upload('order.zip');
  await act(async () => fireEvent.click(await screen.findByRole('button', { name: 'Delete the uploaded scene' })));
  expect(deleted).toEqual(['scene-1']);
  expect(screen.queryByRole('combobox', { name: 'Uploaded scene' })).toBeNull();
});
