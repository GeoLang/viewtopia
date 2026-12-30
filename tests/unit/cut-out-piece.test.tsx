import { MantineProvider } from '@mantine/core';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Export3DPanel } from '../../src/components/tools/Export3DPanel';
import { useAuthStore } from '../../src/features/auth/store';
import { addOutlineLayer, startOutline } from '../../src/features/modelCuts/outline';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { useDrawStore } from '../../src/store/draw';

const ASSETS = [
  { id: 'model-uuid', name: 'office.ifc', asset_type: 'model', status: 'ready' },
  { id: 'dem-uuid', name: 'valley.tif', asset_type: 'terrain', status: 'ready' },
  { id: 'photo-uuid', name: 'ortho.tif', asset_type: 'imagery', status: 'ready' },
];
const NUMBERS: Record<string, number> = { 'model-uuid': 7, 'dem-uuid': 8, 'photo-uuid': 9 };

const requests: { method: string; url: string; body: unknown }[] = [];
let archives: Record<string, unknown>[] = [];
let answers: Record<string, () => Response> = {};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function server(url: string, init?: RequestInit): Response {
  const method = init?.method ?? 'GET';
  requests.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : null });
  const answer = answers[`${method} ${url}`];
  if (answer) return answer();
  if (url === '/tiles/v1/assets') return json(ASSETS);
  if (url === '/tiles/v1/exports/formats') return json({ formats: [] });
  if (url.startsWith('/v1/archives?')) return json({ items: archives });
  const uuid = /^\/v1\/assets\/([a-z-]+)$/.exec(url)?.[1];
  if (uuid) return json({ id: NUMBERS[uuid] });
  return json({ message: `nothing at ${url}` }, 404);
}

const sent = (method: string, url: string) =>
  requests.filter((request) => request.method === method && request.url === url);

beforeEach(() => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  Element.prototype.scrollIntoView = vi.fn();
  requests.length = 0;
  archives = [];
  answers = {};
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => server(url, init)));
  useAuthStore.setState({ token: 'a-session', loggedIn: true });
  useDrawStore.setState({ mode: null, pending: [], features: [] });
  useAgentLayerStore.setState({ layers: [] });
});

const click = (element: Element) => act(async () => { fireEvent.click(element); });

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function openPieces() {
  render(<MantineProvider env="test"><Export3DPanel onClose={() => {}} /></MantineProvider>);
  await click(await screen.findByText('A piece of it'));
  const panel = within(await screen.findByTestId('cut-out-piece'));
  const choose = async (label: string, option: string) => {
    await click(panel.getByRole('combobox', { name: label }));
    await click(await screen.findByRole('option', { name: option }));
  };
  return { panel, choose };
}

const CORNERS: [number, number][] = [[7, 46], [7.001, 46], [7.001, 46.001]];

function drawArea() {
  const { addPendingPoint, finishFeature } = useDrawStore.getState();
  useDrawStore.setState({ mode: 'polygon' });
  for (const [longitude, latitude] of CORNERS) addPendingPoint(longitude, latitude);
  finishFeature();
}

describe('cutting a piece out of an asset', () => {
  it('sends the drawn area and the asset by its number, then shows and downloads the piece', async () => {
    const { panel, choose } = await openPieces();
    await choose('Model, scan or terrain', 'office.ifc');
    expect(panel.getByRole('button', { name: 'Cut out' })).toHaveProperty('disabled', true);
    await click(panel.getByRole('button', { name: 'Draw' }));
    expect(useDrawStore.getState().mode).toBe('polygon');
    drawArea();
    await waitFor(() => expect(useDrawStore.getState().mode).toBeNull());

    answers['POST /v1/archives'] = () => {
      archives = [{ id: 3, name: 'office.ifc, Drawn area 1', format: 'GLTF', status: 'COMPLETE', bytesArchived: 3 * 1024 * 1024 }];
      return json({ id: 3 });
    };
    await click(panel.getByRole('button', { name: 'Cut out' }));

    expect(await panel.findByText('3.0 MB')).toBeTruthy();
    expect(sent('POST', '/v1/archives')[0].body).toEqual({
      name: 'office.ifc, Drawn area 1',
      assetIds: [7],
      type: 'CLIP_POLYGON',
      format: 'GLTF',
      clipPolygon: { type: 'Polygon', coordinates: [[...CORNERS, CORNERS[0]]] },
    });

    URL.createObjectURL = vi.fn(() => 'blob:piece');
    URL.revokeObjectURL = vi.fn();
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe('office.ifc, Drawn area 1.glb');
    });
    answers['GET /v1/archives/3/download'] = () => new Response('glb');
    await click(panel.getByRole('button', { name: 'Download office.ifc, Drawn area 1' }));
    await waitFor(() => expect(anchorClick).toHaveBeenCalled());
  });

  it('asks for an image with a terrain and sends both', async () => {
    drawArea();
    const { panel, choose } = await openPieces();
    await choose('Model, scan or terrain', 'valley.tif');
    expect(panel.getByRole('button', { name: 'Cut out' })).toHaveProperty('disabled', true);
    await choose('Image on the terrain', 'ortho.tif');
    answers['POST /v1/archives'] = () => json({ id: 4 });
    await click(panel.getByRole('button', { name: 'Cut out' }));
    await waitFor(() => expect(sent('POST', '/v1/archives')).toHaveLength(1));
    expect(sent('POST', '/v1/archives')[0].body).toMatchObject({ assetIds: [8, 9] });
  });

  it('shows why the server refused a cut and why another one failed', async () => {
    archives = [{ id: 5, name: 'quarry', format: 'TILESET', status: 'ERROR', bytesArchived: 0, error: 'the asset has no geometry inside the clip area' }];
    drawArea();
    const { panel, choose } = await openPieces();
    expect(await panel.findByText('the asset has no geometry inside the clip area')).toBeTruthy();
    expect(panel.queryByRole('button', { name: 'Download quarry' })).toBeNull();

    await choose('Model, scan or terrain', 'office.ifc');
    answers['POST /v1/archives'] = () => json({ message: 'the clip covers 300.0 square kilometres, and 200 is the most' }, 400);
    await click(panel.getByRole('button', { name: 'Cut out' }));
    expect((await panel.findByRole('alert')).textContent).toContain('200 is the most');
  });

  it('keeps the reason of a refusal while another cut is waited for', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    archives = [{ id: 6, name: 'bridge', format: 'GLTF', status: 'IN_PROGRESS', bytesArchived: 0 }];
    drawArea();
    const { panel, choose } = await openPieces();
    await choose('Model, scan or terrain', 'office.ifc');
    answers['POST /v1/archives'] = () => json({ message: '16 archives are unfinished' }, 429);
    await click(panel.getByRole('button', { name: 'Cut out' }));
    expect((await panel.findByRole('alert')).textContent).toContain('16 archives');

    const lists = () => requests.filter(({ url }) => url.startsWith('/v1/archives?')).length;
    const listsBefore = lists();
    await act(async () => { await vi.advanceTimersByTimeAsync(3000); });

    expect(lists()).toBe(listsBefore + 1);
    expect(panel.getByRole('alert').textContent).toContain('16 archives');
  });
});

describe('the outline of an asset', () => {
  it('becomes a layer, read through the address of the viewer', async () => {
    answers['POST /v1/assets/clipping-polygon'] = () => json({ id: 12 });
    answers['GET /v1/assets/12'] = () => json({ status: 'COMPLETE' });
    answers['GET /v1/assets/12/endpoint'] = () =>
      json({ url: 'https://maps.example.com/api/v1/assets/outline-uuid/documents/doc.geojson?tile_key=k' });
    const outline = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...CORNERS, CORNERS[0]]] } }],
    };
    answers['GET /api/v1/assets/outline-uuid/documents/doc.geojson?tile_key=k'] = () => json(outline);

    await addOutlineLayer(await startOutline('model-uuid'), 'office.ifc');

    expect(sent('POST', '/v1/assets/clipping-polygon')[0].body).toEqual({ assetId: 7 });
    expect(useAgentLayerStore.getState().layers).toMatchObject([
      { name: 'Outline of office.ifc', geojson: outline },
    ]);
  });

  it('that fails adds no layer', async () => {
    answers['GET /v1/assets/12'] = () => json({ status: 'DATA_ERROR' });
    await expect(addOutlineLayer(12, 'office.ifc')).rejects.toThrow('The outline of office.ifc was not made');
    expect(useAgentLayerStore.getState().layers).toEqual([]);
  });
});
