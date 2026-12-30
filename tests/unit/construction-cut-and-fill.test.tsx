import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { useAuthStore } from '../../src/features/auth/store';
import { useSpaceTimeStore } from '../../src/features/spacetime/store';
import { PluginPanel } from '../../src/plugins/PluginHost';
import { useAppStore } from '../../src/store/app';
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

const NO_GROUND = 'there is no ground under the design surface';
const NOTHING = { cutCubicMetres: 0, fillCubicMetres: 0, netCubicMetres: 0, squareMetres: 0, squareMetresWithoutGround: 0 };
const VOLUMES = {
  // a ramp from 3 m under to 3 m over level ground, 120 m long and 100 m wide, summed over cells
  Ramp: { ...NOTHING, cutCubicMetres: 9000.1, fillCubicMetres: 8999.9, netCubicMetres: -0.2, squareMetres: 12000 },
  // half of a ramp of 1 m either way, 120 m wide and 100 m long, lies east of the ground
  'Half outside': { ...NOTHING, cutCubicMetres: 1500, fillCubicMetres: 1500, squareMetres: 6000, squareMetresWithoutGround: 6000 },
};
let server: FakeElementServer;

async function openPanel() {
  render(
    <MantineProvider env="test">
      <PluginPanel pluginId="construction" onClose={() => {}} />
    </MantineProvider>,
  );
  await act(async () => {});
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

async function compare(laterSurvey: string) {
  await choose('New survey or design', `${laterSurvey}, later.xml`);
  await choose('Old survey or existing ground', 'Level, earlier.xml');
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Compute cut and fill' }));
  });
}

function totals() {
  const cells = within(screen.getByTestId('earthworks-table')).getAllByRole('cell');
  return cells.map((cell) => cell.textContent);
}

beforeEach(() => {
  server = new FakeElementServer();
  server.answer = ({ path, url }) => {
    if (path === '/v1/assets/later/earthworks') {
      const total = VOLUMES[url.searchParams.get('surface') as keyof typeof VOLUMES];
      if (!total) return { status: 400, body: { code: 'INVALID_PARAMETER', message: NO_GROUND } };
      const image = { west: 9, south: 45, east: 9.002, north: 45.002, darkestMetres: 3, pngBase64: '' };
      const answer = { cellMetres: 0.1, total, intervals: [], pastTheEnds: NOTHING, image };
      return { body: { ...answer, groundSquareMetresWithoutDesign: 0, verticalCrsWarning: null } };
    }
    const names = path === '/v1/assets/later/elements' ? ['Ramp', 'Half outside', 'Elsewhere'] : ['Level'];
    const items = names.map((id) => ({ id, label: id, ifcClass: 'TinSurface', storey: null }));
    return { body: { items, total: items.length } };
  };
  server.install();
  vi.stubGlobal('fetch', async () =>
    Response.json([
      { id: 'earlier', name: 'earlier.xml', asset_type: 'model', status: 'ready' },
      { id: 'later', name: 'later.xml', asset_type: 'model', status: 'ready' },
    ]),
  );
  useAuthStore.setState({ token: 'jwt-token', loggedIn: true });
  useAppStore.setState({ renderer: 'cesium' });
});

afterEach(() => {
  server.restore();
  vi.unstubAllGlobals();
});

it('shows equal cut and fill as two volumes', async () => {
  await openPanel();
  await compare('Ramp');

  const [request] = server.requestsTo('/v1/assets/later/earthworks');
  expect(Object.fromEntries(request.url.searchParams)).toEqual({ surface: 'Ramp', ground: 'earlier', groundSurface: 'Level' });
  expect(totals()).toEqual(['Total', '9,000', '9,000', '0']);
  expect(screen.queryByTestId('earthworks-without-ground')).toBeNull();
  expect(screen.queryByTestId('earthworks-without-design')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Fly to it' }));
  const target = useSpaceTimeStore.getState().flyToTarget;
  expect(target?.lng).toBeCloseTo(9.001);
  expect(target?.lat).toBeCloseTo(45.001);
});

it('shows the area without existing ground when two surveys overlap in part', async () => {
  await openPanel();
  await compare('Half outside');

  expect(totals()).toEqual(['Total', '1,500', '1,500', '0']);
  expect(screen.getByTestId('earthworks-without-ground')).toHaveTextContent('6,000 m²');
});

it('shows an error and no volume when two surveys do not overlap', async () => {
  await openPanel();
  await compare('Elsewhere');

  expect(screen.getByTestId('earthworks-error')).toHaveTextContent(NO_GROUND);
  expect(screen.queryByTestId('earthworks-table')).toBeNull();
});

it('asks for the missing account or renderer in place of the fields', async () => {
  useAppStore.setState({ renderer: 'maplibre' });
  await openPanel();
  expect(screen.getByText(/Switch to the CesiumJS renderer/)).toBeInTheDocument();

  act(() => useAuthStore.setState({ token: null, loggedIn: false }));
  expect(screen.getByText('Sign in to run this analysis')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Compute cut and fill' })).toBeNull();
});
