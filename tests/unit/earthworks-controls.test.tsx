import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { useAuthStore } from '../../src/features/auth/store';
import { EarthworksControls } from '../../src/features/scene/EarthworksControls';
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
  image: { west: 10, south: 20, east: 10.01, north: 20.01, darkestMetres: 3.25, pngBase64: '' },
};
const CURVE = {
  expressId: 200,
  name: 'Main road',
  length: 250,
  stations: [],
  namedStations: [{ expressId: 1, name: 'Start', distance: 0, value: 12400, valuesDecrease: false }],
};

const onStation = vi.fn();
let server: FakeElementServer;

async function choose(label: string, option: string) {
  await act(async () => {
    fireEvent.click(screen.getByRole('textbox', { name: label }));
  });
  await act(async () => {
    fireEvent.click(await screen.findByRole('option', { name: option, hidden: true }));
  });
}

beforeEach(async () => {
  server = new FakeElementServer();
  server.answer = ({ path }) => {
    if (path === '/v1/assets/a1b2/earthworks') return { body: ANSWER };
    if (path === '/v1/assets/a1b2/elements/properties') return { body: { items: [], total: 0 } };
    return { body: { total: 1, aggregations: [], groups: [{ value: 'IfcPavement', total: 1, aggregations: [] }] } };
  };
  server.install();
  vi.stubGlobal('fetch', async () =>
    Response.json([
      { id: 'survey', name: 'Site survey', asset_type: 'terrain', status: 'ready' },
      { id: 'late', name: 'Unfinished survey', asset_type: 'terrain', status: 'tiling' },
      { id: 'photo', name: 'Photo', asset_type: 'imagery', status: 'ready' },
    ]),
  );
  onStation.mockReset();
  useAuthStore.setState({ token: 'jwt-token', loggedIn: true });
  useTiles3dLayerStore.setState({ layers: [], loaded: {} });
  render(
    <MantineProvider env="test">
      <EarthworksControls assetId="a1b2" curve={CURVE} lengthUnitMetres={1} onStation={onStation} />
    </MantineProvider>,
  );
  await act(async () => {});
});

afterEach(() => {
  server.restore();
  vi.unstubAllGlobals();
});

it('sends the chosen design and terrain, and lists the volumes per station', async () => {
  const compute = screen.getByRole('button', { name: 'Compute cut and fill' });
  expect(compute).toBeDisabled();

  await choose('Values', 'IfcPavement');
  await choose('Design surface', 'Bottom, such as under a pavement');
  await act(async () => {
    fireEvent.click(screen.getByRole('textbox', { name: 'Existing ground' }));
  });
  expect(screen.queryByRole('option', { name: 'Unfinished survey', hidden: true })).toBeNull();
  expect(screen.queryByRole('option', { name: 'Photo', hidden: true })).toBeNull();
  await choose('Existing ground', 'Site survey');
  await act(async () => {
    fireEvent.click(compute);
  });

  const sent = server.requests.find(({ path }) => path.endsWith('/earthworks'));
  expect(Object.fromEntries(sent?.url.searchParams ?? [])).toEqual({
    filter: '{"@classFullName":{"$in":["IfcPavement"]}}',
    side: 'bottom',
    terrain: 'survey',
    alignment: '200',
    interval: '100',
  });
  const rows = screen.getAllByRole('row').map((row) => row.textContent);
  expect(rows).toEqual(['FromCut, m³Fill, m³Net, m³', '12+400.01,2000-1,200', '12+600.00200200', 'Total1,200200-1,000']);
  expect(screen.getByTestId('earthworks-without-ground')).toHaveTextContent('40 m²');
  expect(screen.getByTestId('earthworks-legend')).toHaveTextContent('darkest at 3.3 m');

  fireEvent.click(screen.getByRole('button', { name: '12+600.0' }));
  expect(onStation).toHaveBeenCalledWith(200);
});
