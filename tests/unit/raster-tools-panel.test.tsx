import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';

vi.mock('../../src/duckdb', () => ({ query: vi.fn(), queryAsGeoJson: vi.fn() }));
vi.mock('../../src/duckdb/importVector', () => ({ importVectorFiles: vi.fn() }));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

const uploadForm = vi.hoisted(() => vi.fn());
vi.mock('../../src/lib/uploadForm', () => ({ uploadForm }));

import { useAuthStore } from '../../src/features/auth/store';
import { mapPointPickClicks, useMapPointPickStore } from '../../src/features/rasterTools/mapPointPick';
import { RasterToolsPanel } from '../../src/features/rasterTools/RasterToolsPanel';
import { forgetRasterOpRun } from '../../src/features/rasterTools/runStore';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { useOgcLayerStore } from '../../src/store/ogcLayers';
import imageChoices from './fixtures/image-periods.json';
import served from './fixtures/raster-ops.json';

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

const TOO_FINE = { error: 'The area is too large for cells of 0.1 m. The finest cell size that fits is 0.49 m. A smaller area can fit too.', finest_cell_size: 0.49 };
const LINES = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', geometry: { type: 'LineString', coordinates: [[7.6, 46.6], [7.7, 46.7]] }, properties: { elevation: 50 } },
  ],
};

let role: string;
let refusal: { status: number; body: unknown } | null;
let jobs: { status: string; error: string | null; progress?: number }[];
let sent: Record<string, unknown>[];
let cancelledJobs: string[];
let summary: unknown;
let tileJsonOfDem: { bounds: number[]; summary?: unknown };
let featureSummary: unknown;
let featureResult: unknown;

function answer(path: string, init?: RequestInit): Response {
  if (path === '/tiles/v1/raster-ops' && init?.method === 'POST') {
    if (refusal) return Response.json(refusal.body, { status: refusal.status });
    const body = JSON.parse(String(init.body));
    sent.push(body);
    const givesFeatures = ['contours', 'find_buildings'].includes(body.op.kind);
    const started = { id: 'result', name: body.name, asset_type: givesFeatures ? 'geojson' : 'imagery', tile_key: 'key', job_id: 'job' };
    return Response.json(started, { status: 202 });
  }
  if (path === '/tiles/v1/raster-ops') return Response.json(served);
  if (path === '/tiles/v1/image-periods') return Response.json(imageChoices);
  if (path === 'https://example.com/scenes/visual?token=1') return new Response('raster');
  if (path === '/tiles/v1/users/me') return Response.json({ id: 'ada', role });
  if (path === '/tiles/v1/assets') {
    return Response.json([
      { id: 'dem', name: 'dem.tif', asset_type: 'imagery', status: 'ready' },
      { id: 'survey', name: 'survey-2020.tif', asset_type: 'imagery', status: 'ready' },
      { id: 'model', name: 'house.ifc', asset_type: 'model', status: 'ready' },
    ]);
  }
  if (path === '/tiles/v1/jobs/job/cancel') {
    cancelledJobs.push('job');
    return Response.json({});
  }
  if (path === '/tiles/v1/jobs/job') return Response.json(jobs.length > 1 ? jobs.shift() : jobs[0]);
  if (path === '/tiles/v1/assets/dem/imagery/tilejson.json') return Response.json(tileJsonOfDem);
  if (path === '/tiles/v1/assets/result/imagery/tilejson.json') {
    return Response.json({
      bounds: [7, 46, 8, 47],
      summary,
    });
  }
  if (path === '/tiles/v1/assets/result/documents/summary.json') {
    return Response.json(featureSummary);
  }
  if (path.startsWith('/tiles/v1/assets/result/documents/doc.geojson')) return Response.json(featureResult);
  return new Response(null, { status: 404 });
}

async function renderPanel(firstChoices: { firstOp?: string; webAddress?: string } = {}) {
  render(
    <MantineProvider env="test">
      <RasterToolsPanel {...firstChoices} onClose={() => {}} />
    </MantineProvider>,
  );
  await screen.findByRole('combobox', { name: 'Tool' });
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

const runButton = () => screen.getByRole('button', { name: 'Run' });

beforeEach(() => {
  role = 'editor';
  refusal = null;
  jobs = [{ status: 'done', error: null }];
  sent = [];
  cancelledJobs = [];
  tileJsonOfDem = { bounds: [7, 46, 8, 47] };
  summary = { kind: 'values', bands: [{ lowest: 0, highest: 61.25, mean: 14.5 }] };
  featureResult = LINES;
  featureSummary = { kind: 'features', count: 1, length_metres: 2031, cost: null, walking_seconds: null };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => answer(url, init));
  useAuthStore.setState({ token: 'jwt-token', loggedIn: true });
  useOgcLayerStore.setState({ layers: [] });
  useAgentLayerStore.setState({ layers: [] });
  forgetRasterOpRun();
});

afterEach(() => vi.unstubAllGlobals());

it('runs a tool on a raster, draws the result and lists its values', async () => {
  await renderPanel();
  await choose('Raster', 'dem.tif');
  expect(screen.queryByRole('option', { name: 'house.ifc', hidden: true })).toBeNull();
  await choose('Tool', 'Slope');
  await act(async () => fireEvent.click(runButton()));

  expect(await screen.findByTestId('raster-tools-summary')).toHaveTextContent('1014.561.25');
  expect(sent).toEqual([{ input: { asset: 'dem' }, op: { kind: 'slope', unit: 'degrees' }, name: 'Slope of dem.tif' }]);
  expect(useOgcLayerStore.getState().layers).toMatchObject([
    { name: 'Slope of dem.tif', type: 'xyz', url: '/tiles/v1/assets/result/imagery/{z}/{x}/{y}.png?tile_key=key' },
  ]);
  expect(screen.getByRole('button', { name: 'Download GeoTIFF' })).toBeEnabled();
});

it.each([
  [[{ value: 1, name: 'visible', square_metres: 1900 }, { value: 7, square_metres: 40 }], 'ClassAreavisible1900 m²740 m²'],
  [[{ value: 1, square_metres: 1900 }], 'ValueArea11900 m²'],
])('lists classes by name where the server has one', async (areas, table) => {
  summary = { kind: 'classes', areas, other_square_metres: 0 };
  await renderPanel();
  await choose('Raster', 'dem.tif');
  await choose('Tool', 'Slope');
  await act(async () => fireEvent.click(runButton()));
  expect((await screen.findByTestId('raster-tools-summary')).textContent).toBe(table);
});

it('shows a report with its notes and gives it as a CSV file', async () => {
  summary = {
    kind: 'report',
    values: [
      { name: 'Area with a curve number', value: 6_030_000, unit: 'm²' },
      { name: 'Runoff volume', value: 312_705.4, unit: 'm³' },
    ],
    notes: ['The basin reaches the edge of the heights, and is not complete.'],
  };
  const saved: Blob[] = [];
  URL.createObjectURL = (blob) => {
    saved.push(blob as Blob);
    return 'blob:report';
  };
  URL.revokeObjectURL = () => {};
  const fileNames: string[] = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    fileNames.push(this.download);
  });
  await renderPanel();
  await choose('Raster', 'dem.tif');
  await choose('Tool', 'Slope');
  await act(async () => fireEvent.click(runButton()));

  expect((await screen.findByTestId('raster-tools-summary')).textContent).toBe(
    'MeasureValueArea with a curve number603.00 haRunoff volume312,705 m³',
  );
  expect(screen.getByText(/is not complete/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
  expect(fileNames).toEqual(['Slope of dem.tif.csv']);
  // Blob.text drops the byte order mark
  expect(await saved[0].text()).toBe(
    [
      'Measure,Value,Unit',
      'Area with a curve number,6030000,m²',
      'Runoff volume,312705.4,m³',
      '"The basin reaches the edge of the heights, and is not complete.",,',
      '',
    ].join('\r\n'),
  );
});

it('runs on the terrain inside the view, and draws features', async () => {
  await renderPanel();
  await choose('Raster', 'Terrain of this server');
  await choose('Tool', 'Contour lines');
  expect(runButton()).toBeDisabled();
  expect(screen.getByTestId('raster-tools-missing')).toHaveTextContent('Fill in: Height between two lines');
  fireEvent.change(screen.getByRole('textbox', { name: /^Height between two lines/ }), { target: { value: '50' } });
  await act(async () => fireEvent.click(runButton()));

  expect(await screen.findByTestId('raster-tools-summary')).toHaveTextContent('1 feature, length 2.0 km');
  expect(sent[0]).toMatchObject({ input: 'terrain', op: { kind: 'contours', interval: 50, base: 0 } });
  expect(sent[0].region).toHaveLength(4);
  const [layer] = useAgentLayerStore.getState().layers;
  expect(layer).toMatchObject({
    name: 'Contour lines of terrain',
    resultUrl: '/tiles/v1/assets/result/documents/doc.geojson?tile_key=key',
  });
  expect(layer.geojson.features).toHaveLength(1);
});

it('shows a report whose map is empty without a drawing problem', async () => {
  featureResult = { type: 'FeatureCollection', features: [] };
  featureSummary = {
    kind: 'report',
    values: [{ name: 'Whole map: patches', value: 360_000, unit: '' }],
    notes: ['The outlines are not on the map, because they have too many points.'],
  };
  await renderPanel();
  await choose('Raster', 'dem.tif');
  await choose('Tool', 'Contour lines');
  fireEvent.change(screen.getByRole('textbox', { name: /^Height between two lines/ }), { target: { value: '50' } });
  await act(async () => fireEvent.click(runButton()));

  expect(await screen.findByTestId('raster-tools-summary')).toHaveTextContent('Whole map: patches360,000');
  expect(screen.queryByText(/no features found/)).toBeNull();
  expect(useAgentLayerStore.getState().layers).toHaveLength(0);
});

it('finds buildings, with the share that is done and the notes of the result', async () => {
  jobs = [
    { status: 'running', error: null, progress: 0.25 },
    { status: 'done', error: null, progress: 1 },
  ];
  featureSummary = { kind: 'buildings', count: 890, square_metres: 504524.4, notes: ['A draft to correct by hand.'] };
  await renderPanel();
  await choose('Raster', 'dem.tif');
  await choose('Tool', 'Buildings of an aerial photo');
  expect(screen.queryByRole('textbox', { name: 'Cell size, m' })).toBeNull();
  await act(async () => fireEvent.click(runButton()));

  expect(await screen.findByText('Computing, 25 %')).toBeInTheDocument();
  expect(await screen.findByTestId('raster-tools-summary', {}, { timeout: 3000 })).toHaveTextContent(/^890 buildings, 50\.\d+ ha$/);
  expect(screen.getByText('A draft to correct by hand.')).toBeInTheDocument();
  expect(sent[0].op).toEqual({ kind: 'find_buildings', smallest_square_metres: 50 });
  await waitFor(() => expect(useAgentLayerStore.getState().layers).toHaveLength(1));
});

it('draws no layer when no building was found', async () => {
  featureSummary = { kind: 'buildings', count: 0, square_metres: 0, notes: [] };
  await renderPanel();
  await choose('Raster', 'dem.tif');
  await choose('Tool', 'Buildings of an aerial photo');
  await act(async () => fireEvent.click(runButton()));

  expect(await screen.findByTestId('raster-tools-summary')).toHaveTextContent(/^0 buildings$/);
  expect(useAgentLayerStore.getState().layers).toEqual([]);
});

it('compares two surveys and lists cut, fill and net', async () => {
  summary = {
    kind: 'height_change',
    cut_cubic_metres: 1500,
    fill_cubic_metres: 250.4,
    net_cubic_metres: -1249.6,
    lowered_square_metres: 900,
    raised_square_metres: 20_000,
    unchanged_square_metres: 5000,
    lowest: -2.5,
    highest: 1,
  };
  await renderPanel();
  await choose('Raster', 'dem.tif');
  await choose('Tool', 'Change between two surveys');
  expect(screen.getByTestId('raster-tools-missing')).toHaveTextContent('Pick: Earlier heights');
  await choose('Earlier heights', 'survey-2020.tif');
  await act(async () => fireEvent.click(runButton()));

  const table = await screen.findByTestId('raster-tools-summary');
  expect(within(table).getByRole('row', { name: /^Cut/ })).toHaveTextContent('Cut1,500 m³900 m²');
  expect(within(table).getByRole('row', { name: /^Net/ })).toHaveTextContent('-1,250 m³');
  expect(sent[0]).toMatchObject({ input: { asset: 'dem' }, op: { kind: 'height_change', earlier: 'survey', error_limit: 0 } });
});

const RING = [[7.6, 46.6, 900], [7.7, 46.6, 900], [7.7, 46.7, 900], [7.6, 46.6, 900]];
const FLAT_RING = RING.map(([longitude, latitude]) => [longitude, latitude]);

it('cuts a raster to the areas of a layer', async () => {
  const feature = (geometry: GeoJSON.Geometry): GeoJSON.Feature => ({ type: 'Feature', properties: {}, geometry });
  const layerOf = (...features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });
  act(() => {
    const { addLayer } = useAgentLayerStore.getState();
    addLayer({ id: 'roads', name: 'roads', geojson: LINES as GeoJSON.FeatureCollection }, false);
    const site = layerOf(
      feature({ type: 'Polygon', coordinates: [RING] }),
      feature({ type: 'MultiPolygon', coordinates: [[RING]] }),
      feature({ type: 'Point', coordinates: [7.6, 46.6] }),
    );
    addLayer({ id: 'site', name: 'site', geojson: site }, false);
  });
  await renderPanel();
  await choose('Raster', 'dem.tif');
  await choose('Tool', 'Cut to an outline');
  expect(runButton()).toBeDisabled();
  await choose('Outline', 'site');
  expect(screen.queryByRole('option', { name: 'roads', hidden: true })).toBeNull();
  await act(async () => fireEvent.click(runButton()));

  await screen.findByTestId('raster-tools-summary');
  expect(sent[0].op).toEqual({ kind: 'clip_to_outline', outline: [[FLAT_RING], [FLAT_RING]] });
});

it('writes a column of a layer into a raster and says which shapes have no number', async () => {
  const zone = (cost: unknown): GeoJSON.Feature => ({
    type: 'Feature',
    properties: { cost, name: 'zone' },
    geometry: { type: 'Polygon', coordinates: [FLAT_RING] },
  });
  const zoning: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [zone('2.5'), zone(null), zone(4)] };
  act(() => useAgentLayerStore.getState().addLayer({ id: 'zoning', name: 'zoning', geojson: zoning }, false));
  await renderPanel();
  await choose('Raster', 'dem.tif');
  await choose('Tool', 'Shapes to raster');
  await choose('Layer and column', 'zoning');
  await choose('Column with the number', 'cost');
  expect(screen.queryByRole('option', { name: 'name', hidden: true })).toBeNull();
  expect(screen.getByText('1 of 3 shapes have no number in this column and are left out.')).toBeVisible();
  await act(async () => fireEvent.click(runButton()));

  await screen.findByTestId('raster-tools-summary');
  const geometry = { type: 'Polygon', coordinates: [FLAT_RING] };
  expect(sent[0].op).toEqual({ kind: 'rasterize', features: [{ value: 2.5, geometry }, { value: 4, geometry }] });
});

it('lists the statistics of each class and sends no cell size to a tool that sets it', async () => {
  const statistics = { square_metres: 900, mean: 12.5, lowest: 0, highest: 40, standard_deviation: 3, sum: 125 };
  summary = { kind: 'class_statistics', classes: [{ value: 10, ...statistics }] };
  await renderPanel();
  await choose('Raster', 'dem.tif');
  await choose('Tool', 'Slope');
  fireEvent.change(screen.getByRole('textbox', { name: 'Cell size, m' }), { target: { value: '5' } });
  await choose('Tool', 'Sharpen a colour image');
  expect(screen.queryByRole('textbox', { name: 'Cell size, m' })).toBeNull();
  await choose('Colour image', 'survey-2020.tif');
  await act(async () => fireEvent.click(runButton()));

  expect(await screen.findByTestId('raster-tools-summary')).toHaveTextContent('10900 m²012.5403125');
  expect(sent[0]).not.toHaveProperty('cell_size');
});

it('opens with a tool picked on the terrain', async () => {
  await renderPanel({ firstOp: 'solar_energy' });
  expect(screen.getByRole('combobox', { name: 'Raster' })).toHaveValue('Terrain of this server');
  await act(async () => fireEvent.click(runButton()));
  await screen.findByTestId('raster-tools-summary');
  expect(sent[0]).toMatchObject({ input: 'terrain', op: { kind: 'solar_energy', month: 6, day: 21, output: 'energy' } });
});

it('writes the formula of an index from its band numbers', async () => {
  await renderPanel();
  await choose('Raster', 'dem.tif');
  await choose('Tool', 'Band math');
  await choose('Formula of an index', 'Open water (NDWI)');
  const formula = screen.getByRole('textbox', { name: /^Formula$/ });
  expect(formula).toHaveValue('(b1 - b3) / (b1 + b3)');
  fireEvent.change(screen.getByRole('textbox', { name: 'Number of nir' }), { target: { value: '7' } });
  expect(formula).toHaveValue('(b1 - b7) / (b1 + b7)');
  await act(async () => fireEvent.click(runButton()));
  await screen.findByTestId('raster-tools-summary');
  expect(sent[0].op).toEqual({ kind: 'bandmath', expr: '(b1 - b7) / (b1 + b7)' });
});

it('makes equal classes between the lowest and the highest value of a result', async () => {
  tileJsonOfDem.summary = { kind: 'values', bands: [{ lowest: 0, highest: 60, mean: 14.5 }] };
  await renderPanel();
  await choose('Raster', 'dem.tif');
  await choose('Tool', 'Reclassify');
  await waitFor(() => expect(screen.getByRole('textbox', { name: 'Highest' })).toHaveValue('60'));
  fireEvent.change(screen.getByRole('textbox', { name: 'Number' }), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: 'Equal classes' }));
  await act(async () => fireEvent.click(runButton()));
  await screen.findByTestId('raster-tools-summary');
  expect(sent[0].op).toEqual({
    kind: 'reclassify',
    classes: [{ min: 0, max: 30, value: 1 }, { min: 30, max: 60.03, value: 2 }],
  });
});

it('uploads the raster of a web address', async () => {
  const uploaded: string[] = [];
  uploadForm.mockImplementation(async (_url: string, form: FormData) => {
    uploaded.push((form.get('file') as File).name);
    return { id: 'dem' };
  });
  await renderPanel({ webAddress: 'https://example.com/scenes/visual?token=1' });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Load' })));
  await waitFor(() => expect(uploaded).toEqual(['visual.tif']));

  fireEvent.change(screen.getByRole('textbox', { name: 'Or from a web address' }), {
    target: { value: 'https://example.com/gone.tif' },
  });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Load' })));
  expect(await screen.findByRole('alert')).toHaveTextContent('answered HTTP 404');
  expect(uploaded).toHaveLength(1);
});

it('draws a result with one band in the chosen colours', async () => {
  await renderPanel();
  await choose('Raster', 'dem.tif');
  await choose('Tool', 'Slope');
  await act(async () => fireEvent.click(runButton()));
  await screen.findByTestId('raster-tools-summary');
  await choose('Colours', 'grays');
  expect(useOgcLayerStore.getState().layers.map(({ url }) => url)).toEqual([
    '/tiles/v1/assets/result/imagery/{z}/{x}/{y}.png?tile_key=key&colors=000000,404040,808080,c0c0c0,ffffff',
  ]);
  expect(screen.getByRole('combobox', { name: 'Colours' })).toHaveValue('grays');
});

it('puts the finest cell size of a refusal in the form', async () => {
  refusal = { status: 400, body: TOO_FINE };
  await renderPanel();
  await choose('Raster', 'dem.tif');
  await choose('Tool', 'Slope');
  await act(async () => fireEvent.click(runButton()));
  expect(await screen.findByRole('alert')).toHaveTextContent(TOO_FINE.error);

  refusal = null;
  fireEvent.click(screen.getByRole('button', { name: 'Use cells of 0.49 m' }));
  expect(screen.queryByRole('alert')).toBeNull();
  await act(async () => fireEvent.click(runButton()));
  await waitFor(() => expect(sent[0]).toMatchObject({ cell_size: 0.49 }));
});

it('cancels a run, and shows why one failed', async () => {
  jobs = [{ status: 'running', error: null }, { status: 'cancelled', error: null }];
  await renderPanel();
  await choose('Raster', 'dem.tif');
  await choose('Tool', 'Slope');
  await act(async () => fireEvent.click(runButton()));
  await act(async () => fireEvent.click(await screen.findByRole('button', { name: 'Cancel' })));
  expect(await screen.findByText('Cancelled.')).toBeVisible();
  expect(cancelledJobs).toEqual(['job']);

  jobs = [{ status: 'failed', error: 'the raster op needed more than its memory' }];
  await act(async () => fireEvent.click(runButton()));
  expect(await screen.findByRole('alert')).toHaveTextContent('the raster op needed more than its memory');
  expect(useOgcLayerStore.getState().layers).toEqual([]);
});

it('takes a place from a click on the map, and Escape stops waiting for one', async () => {
  await renderPanel();
  await choose('Tool', 'Visible ground');
  const pickButton = () => screen.getByRole('button', { name: 'Observer: pick on the map' });
  const closePanel = vi.fn();
  window.addEventListener('keydown', closePanel);

  fireEvent.click(pickButton());
  expect(useMapPointPickStore.getState().mode).not.toBeNull();
  fireEvent.keyDown(pickButton(), { key: 'Escape' });
  expect(useMapPointPickStore.getState().mode).toBeNull();
  expect(closePanel).not.toHaveBeenCalled();
  window.removeEventListener('keydown', closePanel);

  fireEvent.click(pickButton());
  act(() => mapPointPickClicks.onClick(7.65, 46.64));
  expect(screen.getByText('46.64000, 7.65000')).toBeVisible();
  expect(useMapPointPickStore.getState().mode).toBeNull();
  expect(useMapPointPickStore.getState().places).toEqual([{ title: 'Observer', point: [7.65, 46.64] }]);
});

function clear(label: string) {
  const field = screen.getByRole('combobox', { name: label }).closest('.mantine-Select-root');
  const clearButton = field?.querySelector('button');
  if (!clearButton) throw new Error(`${label} has no clear button`);
  fireEvent.click(clearButton);
}

it('clears a layer and a raster that a tool does not need', async () => {
  useAgentLayerStore.setState({ layers: [{ id: 'lines', name: 'Lines', geojson: LINES as GeoJSON.FeatureCollection }] });
  await renderPanel();
  await choose('Raster', 'dem.tif');
  await choose('Tool', 'Groundwater level');
  const bottom = 'Heights of the bottom, used in place of the thickness';
  await choose(bottom, 'survey-2020.tif');
  expect(screen.getByRole('combobox', { name: bottom })).toHaveValue('survey-2020.tif');
  clear(bottom);
  expect(screen.getByRole('combobox', { name: bottom })).toHaveValue('');

  await choose('Tool', 'Heights from contour lines');
  await choose('Contour lines and the column with their height', 'Lines');
  await choose('Points with a height, such as hilltops', 'Lines');
  clear('Points with a height, such as hilltops');
  await act(async () => fireEvent.click(runButton()));
  await screen.findByTestId('raster-tools-summary');
  expect(sent).toMatchObject([{ op: { kind: 'heights_from_contours' } }]);
  expect(sent[0].op).not.toHaveProperty('spot_heights');
});

it('tells a viewer account which role is missing', async () => {
  role = 'viewer';
  await renderPanel();
  expect(screen.getByTestId('raster-tools-viewer')).toHaveTextContent('it needs the editor role');
  await choose('Raster', 'dem.tif');
  await choose('Tool', 'Slope');
  expect(runButton()).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Upload a GeoTIFF' })).toBeDisabled();
});

it('offers to sign in without an account', () => {
  useAuthStore.setState({ token: null, loggedIn: false });
  render(
    <MantineProvider env="test">
      <RasterToolsPanel onClose={() => {}} />
    </MantineProvider>,
  );
  expect(screen.getByText(/need an account/)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled();
});
