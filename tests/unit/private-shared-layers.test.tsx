import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { ModalsProvider } from '@mantine/modals';
import '../../src/actions/dataset';
import { runAction } from '../../src/actions/registry';
import { LayerManager } from '../../src/components/layers/LayerManager';
import { useAuthStore } from '../../src/features/auth/store';
import { OgcServicesTab } from '../../src/features/dataSources/OgcServicesTab';
import { NO_DATASET_ACCESS } from '../../src/features/datasetAccess/unreadableLayers';
import { applyProject, serializeProject } from '../../src/features/project/projectFile';
import { platformTileRequest } from '../../src/lib/platformToken';
import { captureStateForNewDocument, startDocumentBridge } from '../../src/live/documentBridge';
import { LiveShareDialog } from '../../src/live/LiveShareDialog';
import { useLiveStore } from '../../src/live/liveStore';
import { ProjectSwitcher } from '../../src/projects/ProjectSwitcher';
import { useProjectsStore } from '../../src/projects/projectsStore';
import { useWorkspacesStore } from '../../src/projects/workspacesStore';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { useAppStore } from '../../src/store/app';
import { useOgcLayerStore } from '../../src/store/ogcLayers';
import { renderUISpec } from '../../src/viewer/uiSpec';
import { FakeAgoraServer } from './stubs/fakeAgoraServer';
import { draw, jsonResponse, stubMantineBrowserGlobals } from './stubs/liveTestHelpers';

const OWNER = 'jwt-owner';
const MEMBER = 'jwt-member';
const POINT_WKB = [...Buffer.from('0101000000000000000000f03f0000000000000040', 'hex')];
const TILED = 60_000;
const COPIED = 2;

interface FakeDataset {
  id: string;
  name: string;
  visibility: 'public' | 'private';
  project_id: string | null;
  featureCount: number;
  readers: string[];
}

const dataset = (id: string, name: string, over: Partial<FakeDataset> = {}): FakeDataset => ({
  id,
  name,
  visibility: 'private',
  project_id: null,
  featureCount: TILED,
  readers: [OWNER],
  ...over,
});

let datasets: FakeDataset[];
let listingRequests: number;
let listingStatus: number;
let datasetColumnByFile: Record<string, string>;

const PROJECT = {
  id: 'project-1',
  workspace_id: 'workspace-1',
  name: 'Twin',
  description: null,
  created_by: 'owner',
  created_at: '2026-12-22T12:00:00Z',
  updated_at: '2026-12-22T12:00:00Z',
  role: 'owner',
};

function readableBy(authorization: string | null): FakeDataset[] {
  return datasets.filter(
    ({ visibility, readers }) =>
      visibility === 'public' || readers.some((token) => authorization === `Bearer ${token}`),
  );
}

async function fakePlatform(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const path = String(input);
  const file = Object.keys(datasetColumnByFile).find((name) => path.includes(name));
  if (file) return jsonResponse(exportedFeatures(datasetColumnByFile[file]));
  const readable = readableBy(new Headers(init?.headers).get('Authorization'));
  if (path === '/api/v1/datasets') {
    listingRequests += 1;
    if (listingStatus !== 200) return jsonResponse({ error: 'unavailable' }, listingStatus);
    return jsonResponse(readable.map(({ readers: _readers, featureCount: _count, ...row }) => row));
  }
  if (path === '/api/v1/projects') return jsonResponse([PROJECT]);
  if (path === '/api/v1/workspaces') return jsonResponse([{ ...PROJECT, id: 'workspace-1', name: 'Office' }]);
  if (path === '/api/v1/capabilities') return jsonResponse({ email_configured: false });
  if (path.startsWith('/api/v1/projects/')) return jsonResponse([]);
  if (path === '/agora/documents/doc-1') return jsonResponse({ id: 'doc-1', name: 'Map', members: [] });
  if (path === '/agora/documents/doc-1/feeds') return jsonResponse([]);

  const match = /^\/api\/v1\/(datasets|branches)\/([^/]+)(\/.*)?$/.exec(path);
  const found = readable.find(({ id }) => match?.[2] === id || match?.[2] === `${id}-main`);
  if (!match || !found) return jsonResponse({ error: 'not found' }, 404);
  const rest = match[3] ?? '';
  if (rest === '') return jsonResponse({ id: `${found.id}-main`, dataset_id: found.id });
  if (rest === '/branches') return jsonResponse([{ id: `${found.id}-main`, name: 'main' }]);
  if (rest === '/metadata') return jsonResponse({ attribution: null });
  if (rest === '/features/count') return jsonResponse({ count: found.featureCount });
  if (rest.startsWith('/features?')) {
    return jsonResponse({ features: [{ id: 'f-1', geometry_wkb: POINT_WKB, properties: {} }] });
  }
  throw new Error(`nothing fake answers ${path}`);
}

function exportedFeatures(datasetColumn: string): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { ptolemy_dataset_id: datasetColumn },
        geometry: { type: 'Point', coordinates: [1, 2] },
      },
    ],
  };
}

async function drawChatFiles(columns: Record<string, string>): Promise<void> {
  datasetColumnByFile = columns;
  await renderUISpec({
    type: 'map',
    layers: Object.keys(columns).map((file) => ({ name: file, file: `outputs/${file}` })),
  });
}

async function drawFromChat(...names: string[]): Promise<void> {
  for (const name of names) await runAction('dataset.draw_branch', { dataset: name });
  listingRequests = 0;
}

let server: FakeAgoraServer;
let stopBridge: () => void;

function clearMap(): void {
  useAppStore.setState({ layers: [] });
  useAgentLayerStore.setState({ layers: [], rasterLayers: [] });
  useOgcLayerStore.setState({ layers: [] });
}

function shareMap(): void {
  captureStateForNewDocument();
  useLiveStore.getState().connect({ documentId: 'doc-1', token: OWNER });
  server.accept();
}

function openSharedMap(platformToken: string | null): void {
  useLiveStore.getState().disconnect();
  clearMap();
  useAuthStore.setState({ token: platformToken, loggedIn: platformToken !== null });
  useLiveStore.getState().connect({
    documentId: 'doc-1',
    token: 'session',
    role: 'view',
    guest: platformToken === null,
  });
  server.accept({ role: 'view' });
}

function openLayerList(): void {
  draw(
    <LayerManager
      layers={useAppStore.getState().layers}
      onRemove={() => {}}
      onReorder={() => {}}
      onClose={() => {}}
    />,
  );
}

function openLiveShareDialog(): void {
  draw(<LiveShareDialog documentId="doc-1" opened onClose={() => {}} />);
}

async function openProjectSharing(): Promise<void> {
  draw(
    <ModalsProvider>
      <ProjectSwitcher />
    </ModalsProvider>,
  );
  await waitFor(() => expect(useProjectsStore.getState().items).toHaveLength(1));
  act(() => {
    useWorkspacesStore.setState({ activeWorkspaceId: 'workspace-1' });
    useProjectsStore.setState({ activeProjectId: 'project-1' });
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Twin' }));
  fireEvent.click(await screen.findByText('Manage Sharing'));
  await screen.findByRole('button', { name: 'Generate Link' });
}

/** Lets the dataset listing land, for a test that expects nothing on screen after it. */
async function listingAnswered(requests = 1): Promise<void> {
  await waitFor(() => expect(listingRequests).toBe(requests));
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

beforeEach(() => {
  stubMantineBrowserGlobals();
  vi.stubGlobal('fetch', vi.fn(fakePlatform));
  datasets = [
    dataset('parcels', 'Parcels', { readers: [OWNER, MEMBER] }),
    dataset('sensors', 'Sensors', { readers: [OWNER, MEMBER], featureCount: COPIED }),
    dataset('roads', 'Roads', { visibility: 'public' }),
    dataset('shops', 'Shops', { visibility: 'public', featureCount: COPIED }),
    dataset('zoning', 'Zoning', { project_id: PROJECT.id }),
    dataset('sites', 'Sites', { project_id: PROJECT.id, featureCount: COPIED }),
  ];
  listingRequests = 0;
  listingStatus = 200;
  datasetColumnByFile = {};
  clearMap();
  useAuthStore.setState({ token: OWNER, loggedIn: true });
  server = new FakeAgoraServer();
  server.install();
  stopBridge = startDocumentBridge();
});

afterEach(() => {
  cleanup();
  useLiveStore.getState().disconnect();
  stopBridge();
  server.restore();
  useAuthStore.setState({ token: null, loggedIn: false });
  useProjectsStore.setState({ items: [], activeProjectId: null });
  useWorkspacesStore.setState({ items: [], activeWorkspaceId: null });
  vi.unstubAllGlobals();
});

describe('the warning of the live share dialog', () => {
  it('names the layers a guest cannot read apart from the ones copied into the map', async () => {
    await drawFromChat('Parcels', 'Sensors', 'Roads', 'Shops');
    shareMap();
    openLiveShareDialog();

    const warning = await screen.findByTestId('private-data-warning');
    const hidden = within(warning).getByTestId('layers-guests-cannot-read');
    const copied = within(warning).getByTestId('layers-with-copied-features');
    expect(hidden).toHaveTextContent('Parcels');
    expect(hidden).not.toHaveTextContent('Sensors');
    expect(copied).toHaveTextContent('Sensors');
    expect(copied).not.toHaveTextContent('Parcels');
    expect(warning).not.toHaveTextContent(/Roads|Shops/);
    expect(screen.getByTestId('create-share-link')).toBeEnabled();
    expect(listingRequests).toBe(1);
  });

  it('names a chat file when one of its datasets is private', async () => {
    await drawChatFiles({ 'joined.gpkg': 'shops\nsensors', 'open.gpkg': 'shops\nroads' });
    shareMap();
    openLiveShareDialog();

    const copied = await screen.findByTestId('layers-with-copied-features');
    expect(copied).toHaveTextContent('joined.gpkg');
    expect(copied).not.toHaveTextContent('open.gpkg');
  });

  it('is absent when every dataset is public', async () => {
    await drawFromChat('Roads', 'Shops');
    shareMap();
    openLiveShareDialog();
    await listingAnswered();

    expect(screen.queryByTestId('private-data-warning')).toBeNull();
  });

  it('is absent when no layer came from a dataset', async () => {
    useOgcLayerStore.getState().addLayer('Imagery', 'https://tiles.example/{z}/{x}/{y}.png', 'xyz');
    shareMap();
    openLiveShareDialog();
    await screen.findByTestId('live-members');

    expect(screen.queryByTestId('private-data-warning')).toBeNull();
    expect(listingRequests).toBe(0);
  });

  it('leaves out a private layer that was not shared to the live map', async () => {
    await drawFromChat('Parcels');
    useLiveStore.getState().connect({ documentId: 'doc-1', token: OWNER });
    server.accept();
    await drawFromChat('Roads');
    openLiveShareDialog();
    await listingAnswered();

    expect(Object.values(useLiveStore.getState().document.layers).map(({ name }) => name)).toEqual(['Roads']);
    expect(screen.queryByTestId('private-data-warning')).toBeNull();
  });

  it('reports that the check failed', async () => {
    await drawFromChat('Parcels');
    shareMap();
    listingStatus = 503;
    openLiveShareDialog();

    expect(await screen.findByTestId('private-data-unchecked')).toBeInTheDocument();
    expect(screen.queryByTestId('private-data-warning')).toBeNull();
  });
});

describe('the warning of the project sharing dialog', () => {
  it('names private datasets that are not in the project', async () => {
    await drawFromChat('Parcels', 'Sensors', 'Zoning', 'Sites', 'Roads');
    await openProjectSharing();

    const warning = await screen.findByTestId('private-data-warning');
    expect(within(warning).getByTestId('layers-guests-cannot-read')).toHaveTextContent('Parcels');
    expect(within(warning).getByTestId('layers-with-copied-features')).toHaveTextContent('Sensors');
    expect(warning).not.toHaveTextContent(/Zoning|Sites|Roads/);
    expect(listingRequests).toBe(1);
  });

  it('names a chat file when one of its datasets is not in the project', async () => {
    await drawChatFiles({ 'joined.gpkg': 'sites\nsensors', 'project.gpkg': 'sites\nzoning' });
    await openProjectSharing();

    const copied = await screen.findByTestId('layers-with-copied-features');
    expect(copied).toHaveTextContent('joined.gpkg');
    expect(copied).not.toHaveTextContent('project.gpkg');
  });

  it('is absent when every private dataset is in the project', async () => {
    await drawFromChat('Zoning', 'Sites');
    await openProjectSharing();
    await listingAnswered();

    expect(screen.queryByTestId('private-data-warning')).toBeNull();
  });
});

describe('a shared map opened by somebody else', () => {
  it('tells a guest which layer they have no access to, in one request', async () => {
    await drawFromChat('Parcels', 'Sensors', 'Zoning', 'Roads');
    shareMap();
    openSharedMap(null);
    openLayerList();

    expect(await screen.findAllByText(NO_DATASET_ACCESS)).toHaveLength(2);
    expect(noAccessRow('Parcels')).toBe(true);
    expect(noAccessRow('Zoning')).toBe(true);
    expect(noAccessRow('Roads')).toBe(false);
    expect(useAgentLayerStore.getState().layers[0]).toMatchObject({ name: 'Sensors' });
    expect(useAgentLayerStore.getState().layers[0].geojson.features).toHaveLength(1);
    expect(listingRequests).toBe(1);
  });

  it('gives a member with a grant the data and no message', async () => {
    await drawFromChat('Parcels', 'Sensors');
    shareMap();
    openSharedMap(MEMBER);
    openLayerList();
    await listingAnswered();

    expect(screen.getByText('Parcels')).toBeInTheDocument();
    expect(screen.queryByTestId('layer-no-access')).toBeNull();
    const [parcels] = useOgcLayerStore.getState().layers;
    expect(platformTileRequest(parcels.url).headers).toEqual({ Authorization: `Bearer ${MEMBER}` });
  });

  it('drops the message when the guest signs in to an account with a grant', async () => {
    await drawFromChat('Parcels');
    shareMap();
    openSharedMap(null);
    openLayerList();
    await screen.findByText(NO_DATASET_ACCESS);

    act(() => useAuthStore.setState({ token: MEMBER, loggedIn: true }));

    await listingAnswered(2);
    expect(screen.queryByTestId('layer-no-access')).toBeNull();
  });

  it('shows the same message to the owner of a dataset that was deleted', async () => {
    await drawFromChat('Parcels');
    datasets = datasets.filter(({ id }) => id !== 'parcels');
    openServices();

    expect(await screen.findByText(NO_DATASET_ACCESS)).toBeInTheDocument();
  });

  it('claims nothing about access when ptolemy does not answer', async () => {
    await drawFromChat('Parcels');
    shareMap();
    openSharedMap(null);
    listingStatus = 503;
    openLayerList();
    await listingAnswered();

    expect(screen.queryByTestId('layer-no-access')).toBeNull();
  });

  it('marks the layer of a saved project map for a member without a grant', async () => {
    await drawFromChat('Zoning', 'Parcels');
    const saved = JSON.parse(JSON.stringify(serializeProject('Twin')));
    clearMap();
    useAuthStore.setState({ token: MEMBER });
    applyProject(saved);
    openServices();

    expect(await screen.findAllByText(NO_DATASET_ACCESS)).toHaveLength(1);
    expect(listingRequests).toBe(1);
  });
});

function openServices(): void {
  draw(<OgcServicesTab layers={useOgcLayerStore.getState().layers} onRemove={() => {}} />);
}

function noAccessRow(name: string): boolean {
  const row = screen.getByText(name).closest<HTMLElement>('.mantine-Paper-root');
  if (!row) throw new Error(`no row for ${name}`);
  return within(row).queryByTestId('layer-no-access') !== null;
}
