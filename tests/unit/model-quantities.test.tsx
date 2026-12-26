import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { useAuthStore } from '../../src/features/auth/store';
import { ModelQuantities } from '../../src/features/elements/ModelQuantities';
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

const ASSET_PATH = '/v1/assets/a1b2';
const BY_CLASS = {
  id: 'g1',
  name: 'By class',
  groups: [
    { name: 'Walls', filter: { '@classFullName': { $in: ['IfcWall'] } } },
    { name: 'Doors', filter: { '@classFullName': { $in: ['IfcDoor'] } } },
  ],
};
const BY_HAND = { id: 'g2', name: 'From the API', groups: [{ name: 'Long', filter: { 'Q.Length': { $gt: 3 } } }] };

const send = vi.fn();
const onError = vi.fn();
let server: FakeElementServer;
let saved: unknown[];
let hasCarbonFactors: boolean;

const rows = () =>
  within(screen.getByTestId('quantity-table'))
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent));

async function renderQuantities(canEdit: boolean) {
  render(
    <MantineProvider env="test">
      <ModelQuantities assetId="a1b2" canEdit={canEdit} onError={onError} clearError={() => {}} />
    </MantineProvider>,
  );
  await act(async () => {});
}

beforeEach(() => {
  saved = [BY_CLASS];
  hasCarbonFactors = false;
  server = new FakeElementServer();
  server.answer = ({ path }) => {
    if (path === `${ASSET_PATH}/groupings`) return { body: { baseAssetId: 'first-version', items: saved } };
    if (path.endsWith('/quantities')) {
      return {
        body: {
          name: 'By class',
          groups: [
            { name: 'Walls', elements: 1200, elementsWithoutVolume: 0, cubicMetres: 1234.567, cubicMetresWithFactor: 1000, kgCo2e: 250000.4 },
            { name: 'Doors', elements: 3, elementsWithoutVolume: 2, cubicMetres: 0.5, cubicMetresWithFactor: 0, kgCo2e: 0 },
            { name: 'Sites', elements: 0, elementsWithoutVolume: 0, cubicMetres: 0, cubicMetresWithFactor: 0, kgCo2e: 0 },
          ],
          notGrouped: { elements: 1, elementsWithoutVolume: 0, cubicMetres: 1, cubicMetresWithFactor: 1, kgCo2e: -40 },
          hasCarbonFactors,
        },
      };
    }
    if (path === `${ASSET_PATH}/carbon-factors`) {
      return {
        body: {
          factors: [{ material: 'Old steel', kgCo2ePerCubicMetre: 12000 }],
          materials: [
            { material: 'Brick, "red"', cubicMetres: 3 },
            { material: 'Concrete ', cubicMetres: 6 },
          ],
        },
      };
    }
    if (path === `${ASSET_PATH}/elements/properties`) {
      return { body: { items: [{ name: 'Type.Name' }, { name: 'Pset_WallCommon.FireRating' }], total: 2 } };
    }
    const values = ['IfcDoor', 'IfcWall', null];
    return { body: { total: 3, aggregations: [], groups: values.map((value) => ({ value, total: 1, aggregations: [] })) } };
  };
  server.install();
  send.mockReset();
  send.mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', send);
  onError.mockReset();
  useAuthStore.setState({ token: 'jwt-token', loggedIn: true });
  useTiles3dLayerStore.setState({ layers: [], loaded: {} });
});

afterEach(() => server.restore());

describe('ModelQuantities', () => {
  it('lists each group, the rest and the total, and counts elements without a volume', async () => {
    await renderQuantities(true);

    expect(rows()).toEqual([
      ['Walls', '1,200', '1,234.57'],
      ['Doors', '3', '0.50'],
      ['Not grouped', '1', '1.00'],
      ['Total', '1,204', '1,236.07'],
    ]);
    expect(screen.getByTestId('quantities-without-volume')).toHaveTextContent('2 of 1,204 elements have no volume');
    expect(screen.getByTestId('quantities-empty-groups')).toHaveTextContent('1 group has no element');
  });

  it('shows a guest the totals and nothing to change them with', async () => {
    useAuthStore.setState({ token: null, loggedIn: false });
    await renderQuantities(false);

    expect(rows()).toHaveLength(4);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows the carbon and the volume it covers once the model has factors', async () => {
    hasCarbonFactors = true;
    await renderQuantities(false);

    expect(rows().map((row) => row.at(-1))).toEqual(['250,000', '–', '-40', '249,960']);
    expect(screen.getByTestId('quantities-carbon-share')).toHaveTextContent('1,001.00 of 1,236.07 m³, 81%');
    expect(screen.queryByTestId('carbon-factors')).not.toBeInTheDocument();
  });

  it('uploads the filled in factors under the exact material names and shows the new totals', async () => {
    await renderQuantities(true);
    expect(screen.queryByTestId('quantities-carbon-share')).not.toBeInTheDocument();
    hasCarbonFactors = true;

    const csv = 'material,volume_m3,kg_co2e_per_m3\r\n"Brick, ""red""",3,\r\nConcrete ,6,250.5\r\n';
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File([csv], 'factors.csv')] } });

    expect(await screen.findByTestId('quantities-carbon-share')).toBeInTheDocument();
    const [url, { method, body }] = send.mock.calls[0];
    expect([url, method]).toEqual(['/v1/assets/a1b2/carbon-factors', 'PUT']);
    expect(JSON.parse(body)).toEqual({ factors: [{ material: 'Concrete ', kgCo2ePerCubicMetre: 250.5 }] });
    expect(screen.getByTestId('carbon-factors-notice')).toHaveTextContent('1 of the 2 materials');
    expect(onError).not.toHaveBeenCalled();
  });

  it('downloads the csv and shows its link', async () => {
    const createObjectURL = vi.fn().mockReturnValue('blob:csv');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    send.mockResolvedValue(new Response('element_id,name', { status: 200 }));
    await renderQuantities(false);

    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
    await act(async () => {});

    const path = '/v1/assets/a1b2/groupings/g1/quantities.csv';
    expect(send.mock.calls[0][0]).toBe(path);
    expect((click.mock.instances[0] as unknown as HTMLAnchorElement).download).toBe('By class.csv');
    expect(await createObjectURL.mock.calls[0][0].text()).toBe('element_id,name');
    expect(screen.getByLabelText('CSV link')).toHaveValue(
      `${window.location.origin}/v1/assets/first-version/groupings/g1/newest-quantities.csv`,
    );
    expect(onError).not.toHaveBeenCalled();
  });

  it('saves one group per value of the chosen property', async () => {
    saved = [];
    await renderQuantities(true);
    fireEvent.click(screen.getByRole('button', { name: 'New grouping' }));
    await act(async () => {});

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: ' Classes ' } });
    fireEvent.click(screen.getByRole('button', { name: 'One group per value' }));
    fireEvent.change(screen.getByLabelText('Name of group 1'), { target: { value: 'Doors' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await act(async () => {});

    expect(send).toHaveBeenCalledTimes(1);
    const [url, { method, body }] = send.mock.calls[0];
    expect(url).toMatch(/^\/v1\/assets\/a1b2\/groupings\/[0-9a-f-]{36}$/);
    expect(method).toBe('PUT');
    expect(JSON.parse(body)).toEqual({
      name: 'Classes',
      groups: [
        { name: 'Doors', filter: { '@classFullName': { $in: ['IfcDoor'] } } },
        { name: 'IfcWall', filter: { '@classFullName': { $in: ['IfcWall'] } } },
      ],
    });
    expect(screen.queryByTestId('grouping-editor')).not.toBeInTheDocument();
  });

  it('keeps the id of an edited grouping and stays open when the server refuses it', async () => {
    await renderQuantities(true);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    await act(async () => {});
    send.mockResolvedValue(new Response(JSON.stringify({ message: 'two groups are named "Doors"' }), { status: 400 }));

    fireEvent.change(screen.getByLabelText('Name of group 1'), { target: { value: 'Doors' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await act(async () => {});

    expect(send.mock.calls[0][0]).toBe('/v1/assets/a1b2/groupings/g1');
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'two groups are named "Doors"' }));
    expect(screen.getByTestId('grouping-editor')).toBeInTheDocument();
  });

  it('offers no edit for filters the editor cannot show, and deletes the grouping', async () => {
    saved = [BY_HAND];
    await renderQuantities(true);
    expect(screen.queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();

    saved = [];
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await act(async () => {});

    expect(send.mock.calls[0]).toEqual(['/v1/assets/a1b2/groupings/g2', expect.objectContaining({ method: 'DELETE' })]);
    expect(screen.queryByTestId('quantity-table')).not.toBeInTheDocument();
  });
});
