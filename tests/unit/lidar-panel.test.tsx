import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';

vi.mock('../../src/duckdb', () => ({ query: vi.fn(), queryAsGeoJson: vi.fn() }));
vi.mock('../../src/duckdb/importVector', () => ({ importVectorFiles: vi.fn() }));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

import { useAuthStore } from '../../src/features/auth/store';
import { LidarPanel } from '../../src/features/lidar/LidarPanel';
import { forgetRasterOpRun } from '../../src/features/rasterTools/runStore';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { useOgcLayerStore } from '../../src/store/ogcLayers';
import { useTiles3dLayerStore } from '../../src/store/tiles3dLayers';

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

const SCAN = {
  points: 11_512_088,
  width_metres: 1000,
  depth_metres: 1000,
  spacing_metres: 0.2947,
  suggested_cell_size: 1,
  crs: 'EPSG:2056',
  no_rasters_because: null,
  cleaned: null,
};
const CLEANED = { points_read: 1000, points_written: 900, stray_points: 100, ground_points: 400, colored_points: null, notes: [] };

let sent: Record<string, unknown>[];
let noRasters: string | null;
let job: { status: string; error: string | null };
let cleanedNotes: string[];

function answer(path: string, init?: RequestInit): Response {
  if (path === '/tiles/v1/scan-ops') {
    const body = JSON.parse(String(init?.body));
    sent.push(body);
    const isScan = ['cleaned_scan', 'cut_scan'].includes(body.product.kind);
    const started = { id: 'result', name: body.name, asset_type: isScan ? 'pointcloud' : 'imagery', tile_key: 'key', job_id: 'job' };
    return Response.json(started, { status: 202 });
  }
  if (path === '/tiles/v1/users/me') return Response.json({ id: 'ada', role: 'editor' });
  if (path === '/tiles/v1/assets') {
    return Response.json([
      { id: 'scan', name: 'bern.las', asset_type: 'pointcloud', status: 'error' },
      { id: 'north', name: 'north.laz', asset_type: 'pointcloud', status: 'ready' },
      { id: 'dem', name: 'dem.tif', asset_type: 'imagery', status: 'ready' },
    ]);
  }
  if (path === '/tiles/v1/assets/north/scan') return Response.json(SCAN);
  if (path === '/tiles/v1/assets/scan/scan') return Response.json({ ...SCAN, no_rasters_because: noRasters });
  if (path === '/tiles/v1/assets/result/scan') return Response.json({ ...SCAN, cleaned: { ...CLEANED, notes: cleanedNotes } });
  if (path === '/tiles/v1/jobs/job') return Response.json(job);
  if (path === '/tiles/v1/assets/result/imagery/tilejson.json') {
    return Response.json({
      bounds: [7, 46, 8, 47],
      summary: {
        kind: 'values',
        bands: [{ lowest: 495, highest: 635, mean: 540 }],
        ground: { points: 5_218_908, found_by_the_filter: false },
      },
    });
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

async function renderPanelWithScan() {
  render(
    <MantineProvider env="test">
      <LidarPanel onClose={() => {}} />
    </MantineProvider>,
  );
  await screen.findByRole('combobox', { name: 'Scan' });
  await choose('Scan', 'bern.las');
  await screen.findByTestId('lidar-scan-facts');
}

const run = () => act(async () => fireEvent.click(screen.getByRole('button', { name: 'Run' })));
const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByRole('textbox', { name: label }), { target: { value } });

beforeEach(() => {
  sent = [];
  noRasters = null;
  job = { status: 'done', error: null };
  cleanedNotes = [];
  useAgentLayerStore.setState({ layers: [] });
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => answer(url, init));
  useAuthStore.setState({ token: 'jwt-token', loggedIn: true });
  useOgcLayerStore.setState({ layers: [] });
  useTiles3dLayerStore.setState({ layers: [] });
  forgetRasterOpRun();
});

afterEach(() => vi.unstubAllGlobals());

it('makes a terrain model of a scan that could not be drawn, and draws it', async () => {
  await renderPanelWithScan();
  expect(screen.getByTestId('lidar-scan-facts')).toHaveTextContent(
    '11,512,088 points, 1.0 km x 1.0 km, about 0.29 m apart, EPSG:2056',
  );
  expect(screen.queryByRole('option', { name: 'dem.tif', hidden: true })).toBeNull();
  type(/^Widest building/, '60');
  await run();

  expect(await screen.findByTestId('raster-tools-summary')).toHaveTextContent('1495540635');
  expect(screen.getByText('5,218,908 ground points, classed as ground in the scan.')).toBeVisible();
  expect(sent).toEqual([
    {
      input: 'scan',
      product: {
        kind: 'terrain_model',
        ground: { widest_object: 60, steepest_slope_percent: 15 },
        largest_gap: 50,
      },
      name: 'Terrain model of bern.las',
    },
  ]);
  expect(useOgcLayerStore.getState().layers).toMatchObject([{ name: 'Terrain model of bern.las' }]);
});

it('asks for a percentile of the heights above ground', async () => {
  await renderPanelWithScan();
  await choose('Result', 'Height above ground');
  await choose('Statistic', 'Percentile');
  type(/^Percentile/, '101');
  expect(screen.getByTestId('lidar-missing')).toHaveTextContent('The percentile takes 0 to 100.');
  type(/^Percentile/, '90');
  type(/^Cell size/, '2');
  await run();
  expect(sent[0]).toMatchObject({
    cell_size: 2,
    product: { kind: 'heights', statistic: { percentile: 90 }, above_ground: true },
  });
});

it('cleans a scan with the chosen steps, and lists what changed', async () => {
  noRasters = 'the scan has no coordinate system, and a raster needs one';
  await renderPanelWithScan();
  expect(screen.getByTestId('lidar-missing')).toHaveTextContent('has no coordinate system');
  await choose('Result', 'Cleaned scan');
  fireEvent.click(screen.getByRole('checkbox', { name: 'Remove stray points' }));
  fireEvent.click(screen.getByRole('checkbox', { name: /^Find the ground/ }));
  expect(screen.getByTestId('lidar-missing')).toHaveTextContent('Choose at least one step.');
  await choose('Keep only these classes', 'Building');
  type(/^Thin to one point/, '0.5');
  await choose('Colour from an aerial photo', 'dem.tif');
  await run();

  expect((await screen.findByTestId('raster-tools-summary')).textContent).toBe(
    'PointsPoints before1,000Points after900Stray points removed100Ground points400',
  );
  expect(sent[0]).toEqual({
    input: 'scan',
    product: { kind: 'cleaned_scan', stray_beyond_deviations: null, ground: null, kept_classes: [6], spacing: 0.5, colors_from: 'dem' },
    name: 'Cleaned scan of bern.las',
  });
  expect(useTiles3dLayerStore.getState().layers).toMatchObject([
    { id: 'result', url: '/tiles/v1/assets/result/tileset.json?tile_key=key' },
  ]);
  expect(screen.getByRole('alert')).toHaveTextContent('CesiumJS globe');
  expect(screen.getByRole('button', { name: 'Download LAZ' })).toBeEnabled();
});

const SITE = [
  [
    [7.4, 46.9],
    [7.5, 46.9],
    [7.5, 47],
    [7.4, 46.9],
  ],
];

function addSiteLayer() {
  useAgentLayerStore.getState().addLayer({
    id: 'site',
    name: 'Site',
    geojson: {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: SITE } }],
    },
    color: '#ff0000',
    visible: true,
  });
}

it('cuts two scans to an outline of the map, and can leave the outline out again', async () => {
  cleanedNotes = ['The heights of bern.las are measured from LN02 height.'];
  addSiteLayer();
  await renderPanelWithScan();
  await choose('Result', 'Cut or joined scan');
  expect(screen.getByTestId('lidar-missing')).toHaveTextContent('Pick an outline, or scans to join.');
  await choose('Join with', 'north.laz');
  await choose('Outline', 'Site');
  await choose('Keep', 'Points outside the outline');
  await run();
  expect(sent[0]).toEqual({
    input: 'scan',
    product: { kind: 'cut_scan', joined_with: ['north'], outline: [SITE], keep: 'outside' },
    name: 'Cut or joined scan of bern.las',
  });
  expect(await screen.findByText(cleanedNotes[0])).toBeVisible();
  expect(screen.getByRole('button', { name: 'Download LAZ' })).toBeEnabled();

  const outline = screen.getByRole('combobox', { name: 'Outline' }).closest('.mantine-Select-root');
  await act(async () => fireEvent.click(outline!.querySelector('button')!));
  expect(screen.queryByRole('combobox', { name: 'Keep' })).toBeNull();
  await run();
  expect(sent[1]).toMatchObject({ product: { joined_with: ['north'], outline: null } });
});

it('joins without an outline when the picked layer has left the map', async () => {
  addSiteLayer();
  await renderPanelWithScan();
  await choose('Result', 'Cut or joined scan');
  await choose('Join with', 'north.laz');
  await choose('Outline', 'Site');
  expect(screen.getByRole('combobox', { name: 'Keep' })).toBeVisible();
  act(() => useAgentLayerStore.setState({ layers: [] }));
  expect(screen.queryByRole('combobox', { name: 'Keep' })).toBeNull();
  await run();
  expect(sent[0]).toMatchObject({ product: { joined_with: ['north'], outline: null } });
});

it('never joins a scan with itself', async () => {
  await renderPanelWithScan();
  await choose('Result', 'Cut or joined scan');
  await choose('Join with', 'north.laz');
  const others = screen.getByRole('listbox', { name: 'Join with', hidden: true });
  expect(within(others).queryByRole('option', { name: 'bern.las', hidden: true })).toBeNull();
  expect(screen.queryByTestId('lidar-missing')).toBeNull();
  await choose('Scan', 'north.laz');
  await screen.findByTestId('lidar-scan-facts');
  expect(screen.getByTestId('lidar-missing')).toHaveTextContent('Pick an outline, or scans to join.');
});

it('offers the file of a scan that has too many points to be drawn', async () => {
  job = { status: 'failed', error: 'too many points' };
  await renderPanelWithScan();
  await choose('Result', 'Cut or joined scan');
  await choose('Join with', 'north.laz');
  await run();
  expect(await screen.findByRole('alert')).toHaveTextContent('can be downloaded, but it cannot be drawn: too many points');
  expect(screen.getByRole('button', { name: 'Download LAZ' })).toBeEnabled();
  expect(sent[0]).toMatchObject({ product: { joined_with: ['north'], outline: null } });
});
