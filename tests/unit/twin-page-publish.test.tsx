import { MantineProvider } from '@mantine/core';
import { ModalsProvider } from '@mantine/modals';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../src/features/auth/store';
import { EMPTY_TWIN_PAGE, type CatalogueEntry, type EntrySource, type PortalSource } from '../../src/features/twinPage/content';
import { datasetOpens } from '../../src/features/twinPage/makePublic';
import { PublishTab } from '../../src/features/twinPage/PublishTab';
import { checkAsVisitor } from '../../src/features/twinPage/visitorCheck';
import { sessionToken } from './stubs/sessions';

window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const DATASET_ID = '11111111-1111-4111-8111-111111111111';
const ASSET_ID = '22222222-2222-4222-8222-222222222222';

let number = 0;
function entry(name: string, source: EntrySource): CatalogueEntry {
  number += 1;
  return { id: `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`, name, description: '', credit: '', licence: '', source };
}
const service = (type: 'xyz' | 'arcgis' | 'wmts', url: string): EntrySource => ({ kind: 'service', type, url });
const wms = (layer: string): EntrySource => ({ kind: 'service', type: 'wms', url: 'https://wms.example/ows', layer });
const portal = (type: PortalSource['type'], url: string): EntrySource => ({ kind: 'portal', type, url, query: '' });
const DATASET: EntrySource = { kind: 'dataset', dataset_id: DATASET_ID };

interface Asked {
  url: URL;
  method: string;
  isSigned: boolean;
  body: unknown;
}
let asked: Asked[] = [];
let isPublic = false;
let featureCount = 1;
let status: { address: string; published_at: string | null } | null = null;

function answer({ url, method, isSigned, body }: Asked): Response {
  const { host, pathname } = url;
  if (host === 'closed.example') throw new TypeError('Failed to fetch');
  if (host === 'refusing.example') return new Response('', { status: 403 });
  if (host === 'empty.example') return new Response('', { status: 404 });
  if (host === 'arcgis.example') return Response.json({ error: { code: 499, message: 'Token Required' } });
  if (host === 'ckan.example') return Response.json({ result: { count: 0, results: [] } });
  if (host.endsWith('.example')) return new Response('');
  if (pathname.endsWith('/twin-page')) {
    if (method === 'DELETE') return new Response(null, { status: 204 });
    if (method === 'GET') return status ? Response.json(status) : new Response('not found', { status: 404 });
    const { address } = body as { address: string };
    if (address === 'taken') return new Response('Another project uses this address.', { status: 409 });
    return Response.json({ address, published_at: '2026-12-31T12:00:00Z' });
  }
  if (pathname === `/api/v1/datasets/${DATASET_ID}` && method === 'PATCH') {
    isPublic = true;
    return Response.json({});
  }
  if (pathname.endsWith('/contents')) return Response.json({ branches: 4, versions: 212, attachments: 38, columns: 17 });
  if (pathname.endsWith('/branches')) {
    return isPublic || isSigned ? Response.json([{ id: 'main-branch', name: 'main' }]) : new Response('', { status: 404 });
  }
  if (pathname.endsWith('/features/count')) return Response.json({ count: featureCount });
  if (pathname === '/plumb/layers') return Response.json([{ name: 'hillshade', kind: 'raster' }]);
  return new Response('', { status: 404 });
}

beforeEach(() => {
  asked = [];
  isPublic = false;
  featureCount = 1;
  status = null;
  useAuthStore.setState({ loggedIn: true, token: sessionToken('ada') });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (address: string, init?: RequestInit) => {
      const request: Asked = {
        url: new URL(address, window.location.origin),
        method: init?.method ?? 'GET',
        isSigned: new Headers(init?.headers).has('Authorization'),
        body: init?.body && JSON.parse(String(init.body)),
      };
      asked.push(request);
      return answer(request);
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('the check of what visitors can open', () => {
  it('asks without the account and names what is closed', async () => {
    const checked = await checkAsVisitor([
      entry('Parcels', DATASET),
      entry('House', { kind: 'asset', asset_id: ASSET_ID, form: 'tiles3d' }),
      entry('Photo', { kind: 'asset', asset_id: ASSET_ID, form: 'imagery' }),
      entry('Relief', { kind: 'live_raster', layer: 'hillshade' }),
      entry('Gone', { kind: 'live_raster', layer: 'removed' }),
      entry('No answer', service('xyz', 'https://closed.example/{z}/{x}/{y}.png')),
      entry('Refused', service('xyz', 'https://refusing.example/{z}/{x}/{y}.png')),
      entry('Empty tile', service('xyz', 'https://empty.example/{z}/{x}/{y}.png')),
      entry('Zones', service('arcgis', 'https://arcgis.example/rest/services/zones/FeatureServer/0')),
      entry('Open portal', portal('ckan', 'https://ckan.example')),
      entry('Portal for its website only', portal('ckan', 'https://closed.example')),
      entry('Refusing portal', portal('ckan', 'https://refusing.example')),
      entry('Portal with accounts', portal('arcgis', 'https://arcgis.example')),
      entry('Services with accounts', portal('map_service', 'https://arcgis.example/rest/services')),
    ]);
    expect(asked.some(({ isSigned }) => isSigned)).toBe(false);
    expect(checked.map(({ entry: { name }, problem, closedSource }) => [name, problem, closedSource?.kind])).toEqual([
      ['Parcels', expect.stringContaining('private'), 'dataset'],
      ['House', expect.stringContaining('private'), 'asset'],
      ['Photo', expect.stringContaining('private'), 'asset'],
      ['Relief', null, undefined],
      ['Gone', expect.stringContaining('does not have'), undefined],
      ['No answer', expect.stringContaining('other websites'), undefined],
      ['Refused', expect.stringContaining('403'), undefined],
      ['Empty tile', null, undefined],
      ['Zones', expect.stringContaining('Token Required'), undefined],
      ['Open portal', null, undefined],
      ['Portal for its website only', expect.stringContaining('other websites'), undefined],
      ['Refusing portal', expect.stringContaining('403'), undefined],
      ['Portal with accounts', expect.stringContaining('Token Required'), undefined],
      ['Services with accounts', expect.stringContaining('Token Required'), undefined],
    ]);
  });

  it('asks one WMS once and for a tile inside the bounds', async () => {
    await checkAsVisitor([
      entry('Roads', wms('roads')),
      entry('Trees', wms('trees')),
      entry('Tiles', { kind: 'service', type: 'xyz', url: 'https://tiles.example/{z}/{x}/{y}.png', bounds: [-80, 43, -79, 44], tile_zooms: { lowest: 8, highest: 12 } }),
    ]);
    expect(asked.map(({ url }) => url.host).sort()).toEqual(['tiles.example', 'wms.example']);
    expect(asked.find(({ url }) => url.host === 'tiles.example')?.url.pathname).toBe('/8/71/93.png');
  });

  it('says where a large dataset is drawn', async () => {
    isPublic = true;
    featureCount = 500_000;
    const [{ problem, note }] = await checkAsVisitor([entry('Parcels', DATASET)]);
    expect(problem).toBeNull();
    expect(note).toContain('MapLibre');
  });
});

it('lists everything that a public dataset opens', () => {
  expect(datasetOpens({ branches: 4, versions: 212, attachments: 38, columns: 17 })).toBe(
    '4 branches, 212 saved versions with their authors, 38 attached files and 17 columns',
  );
  expect(datasetOpens({ branches: 1, versions: 1, attachments: 0, columns: 1 })).toBe('1 branch, 1 saved version with its author and 1 column');
});

function showTab(isOwner: boolean) {
  const content = { ...EMPTY_TWIN_PAGE, catalogue: [entry('Parcels', DATASET)] };
  render(
    <MantineProvider>
      <ModalsProvider>
        <PublishTab projectId="p1" isOwner={isOwner} content={content} updatedAt="2026-12-31T11:00:00Z" />
      </ModalsProvider>
    </MantineProvider>,
  );
}
const publishButton = () => screen.getByRole('button', { name: /^Publish/ });
const typeAddress = (address: string) => fireEvent.change(screen.getByLabelText('Address'), { target: { value: address } });

describe('the Publish tab', () => {
  it('publishes only after the private dataset was made public', async () => {
    showTab(true);
    await screen.findByText(/dataset is private/);
    typeAddress('harbour');
    expect(publishButton()).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Make public' }));
    await screen.findByText(/4 branches, 212 saved versions/);
    expect(asked.some(({ method }) => method === 'PATCH')).toBe(false);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Make public' }));
    await screen.findByText('Visitors can open every entry.');
    expect(asked.find(({ method }) => method === 'PATCH')?.body).toEqual({ visibility: 'public' });

    typeAddress('Har bour');
    expect(publishButton()).toBeDisabled();
    typeAddress('taken');
    fireEvent.click(publishButton());
    await screen.findByText('Another project uses this address.');
    typeAddress('harbour');
    fireEvent.click(publishButton());
    await screen.findByText('Open the public page');
    expect(asked.filter(({ method }) => method === 'PUT').at(-1)?.body).toEqual({ address: 'harbour', draft_updated_at: '2026-12-31T11:00:00Z' });
    expect(screen.getByRole('textbox', { name: 'Link' })).toHaveValue(`${window.location.origin}/twin/harbour`);
    expect(publishButton()).toBeDisabled();
  });

  it('shows an editor the check but no way to publish', async () => {
    isPublic = true;
    status = { address: 'harbour', published_at: '2026-12-31T10:00:00Z' };
    showTab(false);
    await screen.findByText('Visitors can open every entry.');
    await screen.findByText(/Later changes are not published yet/);
    expect(publishButton()).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Take down' })).toBeNull();
  });

  it('takes the page down and keeps its address', async () => {
    isPublic = true;
    status = { address: 'harbour', published_at: '2026-12-31T12:00:00Z' };
    showTab(true);
    await screen.findByText('Visitors can open every entry.');
    fireEvent.click(await screen.findByRole('button', { name: 'Take down' }));
    await screen.findByText(/stops working within a minute/);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Take down' }));
    await screen.findByText('The page is taken down.');
    expect(asked.some(({ method }) => method === 'DELETE')).toBe(true);
    await waitFor(() => expect(publishButton()).toBeEnabled());
    expect(screen.getByLabelText('Address')).toHaveAttribute('readonly');
  });
});
