import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { useAuthStore } from '../../src/features/auth/store';
import { ModelClashes } from '../../src/features/clashes/ModelClashes';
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
const TEST_PATH = `${ASSET_PATH}/clash-tests/t1`;
const WALLS = {
  id: 't1',
  name: 'Walls',
  first: { filter: { '@classFullName': { $in: ['IfcWall'] } } },
  second: { baseAssetId: null, filter: null },
  overlapToleranceMetres: 0.01,
  clearanceMetres: 0.05,
  includeTouching: false,
  secondModelName: null,
};
const COMPLETE = { status: 'COMPLETE', createdAt: '2026-12-26T20:00:00Z', secondAssetId: 'a1b2', error: null };

const element = (id: string, name: string | null, ifcClass: string) => ({ id, name, class: ifcClass, storey: 'Level 1' });
const clash = (secondId: string, kind: string, metres: number, accepted = false) => ({
  first: element('wall', 'North wall', 'IfcWall'),
  second: element(secondId, null, 'IfcBeam'),
  kind,
  metres,
  position: { longitude: 10, latitude: 20, height: 3 },
  accepted,
});

const send = vi.fn();
const onError = vi.fn();
let server: FakeElementServer;
let run: object | null;
let clashes: ReturnType<typeof clash>[];

const listedIds = () => screen.queryAllByTestId(/^clash-wall /).map((row) => row.dataset.testid);

async function renderClashes(canEdit: boolean) {
  render(
    <MantineProvider env="test">
      <ModelClashes
        models={[{ assetId: 'a1b2', baseAssetId: null, name: 'house.ifc', tileset: undefined }]}
        canEdit={canEdit} onError={onError} clearError={() => {}} />
    </MantineProvider>,
  );
  await act(async () => {});
}

const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name }));
  });

beforeEach(() => {
  run = COMPLETE;
  clashes = [
    clash('small gap', 'clearance', 0.004),
    clash('shallow', 'overlap', 0.012),
    clash('deep', 'overlap', 1.25),
    clash('agreed', 'overlap', 0.2, true),
  ];
  server = new FakeElementServer();
  server.answer = ({ path }) => {
    if (path === `${ASSET_PATH}/clash-tests`) return { body: { items: [{ ...WALLS, run }] } };
    if (path === `${TEST_PATH}/clashes`) return { body: { items: clashes } };
    if (path === `${ASSET_PATH}/elements/properties`) return { body: { items: [], total: 0 } };
    return { body: { total: 1, aggregations: [], groups: [{ value: 'IfcWall', total: 1, aggregations: [] }] } };
  };
  server.install();
  send.mockReset();
  send.mockImplementation(async () => new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', send);
  onError.mockReset();
  useAuthStore.setState({ token: 'jwt-token', loggedIn: true });
  useTiles3dLayerStore.setState({ layers: [], loaded: {} });
});

afterEach(() => {
  vi.useRealTimers();
  server.restore();
});

describe('ModelClashes', () => {
  it('lists the worst open clashes first and the accepted ones on request', async () => {
    await renderClashes(true);

    expect(listedIds()).toEqual(['clash-wall deep', 'clash-wall shallow', 'clash-wall small gap']);
    expect(screen.getByTestId('clash-wall deep')).toHaveTextContent('North wallIfcBeamoverlap 1,250 mm, Level 1');
    expect(screen.getByTestId('clash-counts')).toHaveTextContent('3 open, 1 accepted');

    fireEvent.click(screen.getByLabelText('Show accepted'));
    expect(listedIds()).toContain('clash-wall agreed');
  });

  it('accepts the chosen pair and reads the list again', async () => {
    await renderClashes(true);
    fireEvent.click(screen.getByTestId('clash-wall deep'));
    clashes = clashes.map((known) => (known.second.id === 'deep' ? { ...known, accepted: true } : known));
    await press('Accept');

    expect(send).toHaveBeenCalledWith(`${TEST_PATH}/accepted/wall/deep`, expect.objectContaining({ method: 'PUT' }));
    expect(screen.getByTestId('clash-counts')).toHaveTextContent('2 open, 2 accepted');
    expect(onError).not.toHaveBeenCalled();
  });

  it('starts a run, reads its state until it ends, and then shows the clashes', async () => {
    run = null;
    await renderClashes(true);
    expect(screen.getByTestId('clash-run-status')).toHaveTextContent('Not run on this version');

    vi.useFakeTimers();
    run = { ...COMPLETE, status: 'IN_PROGRESS' };
    await press('Run');
    expect(send).toHaveBeenCalledWith(`${TEST_PATH}/run`, expect.objectContaining({ method: 'POST' }));
    expect(screen.getByRole('button', { name: 'Run' })).toBeDisabled();

    run = COMPLETE;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000);
    });
    expect(listedIds()).toHaveLength(3);
  });

  it('saves millimetres as metres and an empty value list as every element', async () => {
    await renderClashes(true);
    await press('Edit');
    fireEvent.change(screen.getByLabelText('Overlap deeper than, mm'), { target: { value: '25' } });
    fireEvent.change(screen.getByLabelText('Gap smaller than, mm'), { target: { value: '' } });
    await press('Save');

    const [path, { method, body }] = send.mock.calls[0];
    expect([path, method]).toEqual([TEST_PATH, 'PUT']);
    expect(JSON.parse(body)).toEqual({
      name: 'Walls',
      first: WALLS.first,
      second: { baseAssetId: null, filter: null },
      overlapToleranceMetres: 0.025,
      clearanceMetres: null,
      includeTouching: false,
    });
  });

  it('shows a guest the clashes and nothing to change them with', async () => {
    useAuthStore.setState({ token: null, loggedIn: false });
    await renderClashes(false);
    fireEvent.click(screen.getByTestId('clash-wall deep'));

    expect(listedIds()).toHaveLength(3);
    for (const name of ['Run', 'New clash test', 'Edit', 'Delete', 'Accept', 'Create issue']) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
  });
});
