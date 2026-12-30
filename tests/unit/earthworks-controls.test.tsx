import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { useAuthStore } from '../../src/features/auth/store';
import { EarthworksControls, type AlignedModel } from '../../src/features/scene/EarthworksControls';
import { useTiles3dLayerStore } from '../../src/store/tiles3dLayers';
import { FakeElementServer } from './stubs/fakeElementServer';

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

const NOTHING = {
  cutCubicMetres: 0,
  fillCubicMetres: 0,
  netCubicMetres: 0,
  squareMetres: 0,
  squareMetresWithoutGround: 0,
};
const ANSWER = {
  cellMetres: 0.1,
  total: { cutCubicMetres: 1200, fillCubicMetres: 200, netCubicMetres: -1000, squareMetres: 900, squareMetresWithoutGround: 40 },
  intervals: [
    { from: 0, to: 100, ...NOTHING, cutCubicMetres: 1200, netCubicMetres: -1200, squareMetres: 500 },
    { from: 100, to: 200, ...NOTHING },
    { from: 200, to: 250, ...NOTHING, fillCubicMetres: 200, netCubicMetres: 200, squareMetres: 400, squareMetresWithoutGround: 40 },
  ],
  pastTheEnds: NOTHING,
  groundSquareMetresWithoutDesign: null,
  verticalCrsWarning: null,
  image: { west: 10, south: 20, east: 10.01, north: 20.01, darkestMetres: 3.25, pngBase64: '' },
};
const CURVE = {
  expressId: 200,
  name: 'Main road',
  length: 250,
  stations: [],
  namedStations: [{ expressId: 1, name: 'Start', distance: 0, value: 12400, valuesDecrease: false }],
};

const TOTAL_ONLY = { ...ANSWER, intervals: [], groundSquareMetresWithoutDesign: 195319.8 };
const ONE_VERTICAL_CRS = 'The design names no vertical CRS, and the ground names a vertical CRS.';
const NO_GROUND = 'there is no ground under the design surface';
const SURFACES: Record<string, string[]> = { civil: ['Planum', 'DGM_Bestand'], m3: ['Terrain'] };

const onStation = vi.fn();
const ALIGNED_MODEL: AlignedModel = { assetId: 'a1b2', curve: CURVE, lengthUnitMetres: 1, onStation };
let server: FakeElementServer;

async function renderControls(alignedModel: AlignedModel | null) {
  render(
    <MantineProvider env="test">
      <EarthworksControls alignedModel={alignedModel} />
    </MantineProvider>,
  );
  await act(async () => {});
}

async function compute() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Compute cut and fill' }));
  });
}

function earthworksRequest() {
  const sent = server.requests.find(({ path }) => path.endsWith('/earthworks'));
  return { path: sent?.path, query: Object.fromEntries(sent?.url.searchParams ?? []) };
}

async function choose(label: string, option: string) {
  await act(async () => {
    fireEvent.click(screen.getByRole('combobox', { name: label }));
  });
  await act(async () => {
    const options = within(await screen.findByRole('listbox', { name: label, hidden: true }));
    fireEvent.click(await options.findByRole('option', { name: option, hidden: true }));
  });
}

beforeEach(() => {
  server = new FakeElementServer();
  server.answer = ({ path, url }) => {
    if (path === '/v1/assets/a1b2/earthworks') return { body: ANSWER };
    if (path === '/v1/assets/civil/earthworks') {
      return url.searchParams.get('ground') === 'm3'
        ? { status: 400, body: { code: 'INVALID_PARAMETER', message: NO_GROUND } }
        : { body: TOTAL_ONLY };
    }
    if (path === '/v1/assets/survey/earthworks') return { body: { ...TOTAL_ONLY, verticalCrsWarning: ONE_VERTICAL_CRS } };
    if (path === '/v1/assets/resurvey/earthworks') return { body: TOTAL_ONLY };
    const landXmlId = /^\/v1\/assets\/(civil|m3)\/elements$/.exec(path)?.[1];
    if (landXmlId && url.searchParams.get('filter') === '{"@classFullName":"TinSurface"}') {
      const items = SURFACES[landXmlId].map((id) => ({ id, label: id, ifcClass: 'TinSurface', storey: null }));
      return { body: { items, total: items.length } };
    }
    if (path === '/v1/assets/a1b2/elements/properties') return { body: { items: [], total: 0 } };
    return { body: { total: 1, aggregations: [], groups: [{ value: 'IfcPavement', total: 1, aggregations: [] }] } };
  };
  server.install();
  vi.stubGlobal('fetch', async () =>
    Response.json([
      { id: 'survey', name: 'Site survey', asset_type: 'terrain', status: 'ready' },
      { id: 'resurvey', name: 'Site survey in June', asset_type: 'terrain', status: 'ready' },
      { id: 'late', name: 'Unfinished survey', asset_type: 'terrain', status: 'tiling' },
      { id: 'photo', name: 'Photo', asset_type: 'imagery', status: 'ready' },
      { id: 'civil', name: 'surfaces.xml', asset_type: 'model', status: 'ready' },
      { id: 'm3', name: 'M3.LandXML', asset_type: 'model', status: 'ready' },
    ]),
  );
  onStation.mockReset();
  useAuthStore.setState({ token: 'jwt-token', loggedIn: true });
  useTiles3dLayerStore.setState({ layers: [], loaded: {} });
});

afterEach(() => {
  server.restore();
  vi.unstubAllGlobals();
});

it('sends the chosen design and terrain, and lists the volumes per station', async () => {
  await renderControls(ALIGNED_MODEL);
  expect(screen.getByRole('button', { name: 'Compute cut and fill' })).toBeDisabled();

  await choose('Values', 'IfcPavement');
  await choose('Design surface', 'Bottom, such as under a pavement');
  await act(async () => {
    fireEvent.click(screen.getByRole('combobox', { name: 'Old survey or existing ground' }));
  });
  expect(screen.queryByRole('option', { name: 'Unfinished survey', hidden: true })).toBeNull();
  expect(screen.queryByRole('option', { name: 'Photo', hidden: true })).toBeNull();
  await choose('Old survey or existing ground', 'Site survey');
  await compute();

  expect(earthworksRequest().query).toEqual({
    filter: '{"@classFullName":{"$in":["IfcPavement"]}}',
    side: 'bottom',
    terrain: 'survey',
    alignment: '200',
    interval: '100',
  });
  const rows = screen.getAllByRole('row').map((row) => row.textContent);
  expect(rows).toEqual(['FromCut, m³Fill, m³Net, m³', '12+400.01,2000-1,200', '12+600.00200200', 'Total1,200200-1,000']);
  expect(screen.getByTestId('earthworks-without-ground')).toHaveTextContent('40 m²');
  expect(screen.queryByTestId('earthworks-without-design')).toBeNull();
  expect(screen.getByTestId('earthworks-legend')).toHaveTextContent('darkest at 3.3 m');

  fireEvent.click(screen.getByRole('button', { name: '12+600.0' }));
  expect(onStation).toHaveBeenCalledWith(200);
});

it('compares two LandXML surfaces without a model and lists the total alone', async () => {
  await renderControls(null);
  await choose('New survey or design', 'Planum, surfaces.xml');
  await choose('Old survey or existing ground', 'DGM_Bestand, surfaces.xml');
  await compute();

  expect(earthworksRequest()).toEqual({
    path: '/v1/assets/civil/earthworks',
    query: { surface: 'Planum', ground: 'civil', groundSurface: 'DGM_Bestand' },
  });
  const rows = screen.getAllByRole('row').map((row) => row.textContent);
  expect(rows).toEqual(['Cut, m³Fill, m³Net, m³', 'Total1,200200-1,000']);
  expect(screen.getByTestId('earthworks-without-design')).toHaveTextContent('195,320 m² of the old survey');
  expect(screen.getByTestId('earthworks-legend')).toHaveTextContent('Hide the model');
  expect(screen.queryByRole('button', { name: 'Download CSV' })).toBeNull();
});

it.each([
  ['Site survey in June', 'Site survey', 'resurvey', { terrain: 'survey' }],
  ['Site survey', 'Site survey in June', 'survey', { terrain: 'resurvey' }],
  ['Site survey', 'Planum, surfaces.xml', 'survey', { ground: 'civil', groundSurface: 'Planum' }],
  ['Planum, surfaces.xml', 'Site survey', 'civil', { surface: 'Planum', terrain: 'survey' }],
])('compares %s as the new survey with %s as the old one', async (newSurvey, oldSurvey, designAssetId, query) => {
  await renderControls(null);
  await choose('New survey or design', newSurvey);
  await choose('Old survey or existing ground', oldSurvey);
  await compute();

  expect(earthworksRequest()).toEqual({ path: `/v1/assets/${designAssetId}/earthworks`, query });
  expect(screen.getByRole('row', { name: /^Total/ })).toHaveTextContent('Total1,200200-1,000');
});

it('shows the warning about the vertical CRS until the next answer has none', async () => {
  await renderControls(null);
  await choose('New survey or design', 'Site survey');
  await choose('Old survey or existing ground', 'Site survey in June');
  await compute();
  expect(screen.getByTestId('earthworks-vertical-crs-warning')).toHaveTextContent(ONE_VERTICAL_CRS);
  expect(screen.getByRole('row', { name: /^Total/ })).toBeInTheDocument();

  await choose('New survey or design', 'Site survey in June');
  await choose('Old survey or existing ground', 'Site survey');
  await compute();
  expect(screen.getByRole('row', { name: /^Total/ })).toBeInTheDocument();
  expect(screen.queryByTestId('earthworks-vertical-crs-warning')).toBeNull();
});

it('hides the settings of model elements when the design is a terrain', async () => {
  await renderControls(ALIGNED_MODEL);
  expect(screen.getByRole('textbox', { name: 'Interval, m' })).toBeInTheDocument();
  await choose('New survey or design', 'Site survey in June');
  await choose('Old survey or existing ground', 'Site survey');
  await compute();

  expect(screen.queryAllByRole('textbox')).toEqual([]);
  expect(screen.getAllByRole('combobox').map((field) => field.getAttribute('placeholder'))).toEqual([
    'Terrain or LandXML surface',
    'Terrain or LandXML surface',
  ]);
  expect(screen.queryByRole('button', { name: 'Download CSV' })).toBeNull();
  expect(screen.getByTestId('earthworks-legend')).not.toHaveTextContent('Hide the model');
});

it('takes a LandXML surface as the ground of model elements', async () => {
  await renderControls(ALIGNED_MODEL);
  await choose('Values', 'IfcPavement');
  await choose('Design surface', 'Bottom, such as under a pavement');
  await choose('Old survey or existing ground', 'Terrain, M3.LandXML');
  await compute();

  expect(earthworksRequest()).toMatchObject({
    path: '/v1/assets/a1b2/earthworks',
    query: { side: 'bottom', ground: 'm3', groundSurface: 'Terrain', alignment: '200' },
  });
});

it('shows the message of the server when a LandXML design beside a model is refused', async () => {
  await renderControls(ALIGNED_MODEL);
  await choose('New survey or design', 'Planum, surfaces.xml');
  expect(screen.queryByRole('textbox', { name: 'Interval, m' })).toBeNull();
  await choose('Old survey or existing ground', 'Terrain, M3.LandXML');
  await compute();

  expect(screen.getByTestId('earthworks-error')).toHaveTextContent(NO_GROUND);
});
