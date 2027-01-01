import '@testing-library/jest-dom/vitest';
import { MantineProvider } from '@mantine/core';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { EllipsoidTerrainProvider, type Viewer } from 'cesium';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const globe = { terrainProvider: new EllipsoidTerrainProvider() } as Viewer;
const uploads: FormData[] = [];

vi.mock('../../src/scanPage/wasm/tiletopia_scan_wasm', async (original) =>
  (await import('./local-raster-setup')).wasmOfFile(
    original<typeof import('../../src/scanPage/wasm/tiletopia_scan_wasm')>,
    'src/scanPage/wasm/tiletopia_scan_wasm_bg.wasm',
  ),
);
vi.mock('../../src/viewer/showCesiumGlobe', () => ({ showCesiumGlobe: async () => globe }));
vi.mock('../../src/lib/uploadForm', () => ({
  uploadForm: async (_url: string, form: FormData) => {
    uploads.push(form);
    if (uploads.length === 2) throw new Error('Your storage is full.');
    return { id: `asset-${uploads.length}` };
  },
}));

import { LayerManager } from '../../src/components/layers/LayerManager';
import { LocalScanPanel } from '../../src/features/localScans/LocalScanPanel';
import {
  cancelPlacing,
  findProjections,
  placeLocalScan,
  useLocalScanStore,
} from '../../src/features/localScans/localScans';
import { uploadOfferedScan, useScanUploadStore } from '../../src/features/localScans/uploadLocalScan';
import { serializeProject } from '../../src/features/project/projectFile';
import { describedLayers } from '../../src/features/twinPage/layerSources';
import { importFiles, type ImportStatus } from '../../src/lib/importFiles';
import { startDocumentBridge } from '../../src/live/documentBridge';
import { useLiveStore } from '../../src/live/liveStore';
import { useAppStore } from '../../src/store/app';
import { changeLayers, useLayerHistoryStore } from '../../src/store/layerHistory';
import { isLocalIfcLayer, useTiles3dLayerStore } from '../../src/store/tiles3dLayers';
import { CORNER, POINTS_PER_SIDE } from '../lasFile';
import { scanFixture, stubScanWorker, WorkerInThisThread } from './local-scan-setup';
import { FakeAgoraServer } from './stubs/fakeAgoraServer';

window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const { epsgCode } = CORNER;
const MUNICH = { longitude: 11.58, latitude: 48.14 };
const urls = new Set<string>();
const models = () => useTiles3dLayerStore.getState();
const scans = () => useLocalScanStore.getState().scans;
const removeAll = () => {
  for (const { id } of models().layers) models().removeLayer(id);
};

async function drop(...files: File[]): Promise<ImportStatus> {
  const statuses: ImportStatus[] = [];
  await importFiles(files, () => {}, (status) => statuses.push(status));
  expect(statuses).toHaveLength(1);
  return statuses[0];
}

beforeEach(() => {
  stubScanWorker();
  let created = 0;
  URL.createObjectURL = () => {
    const url = `blob:${++created}`;
    urls.add(url);
    return url;
  };
  URL.revokeObjectURL = (url) => void urls.delete(url);
  useLayerHistoryStore.getState().clear();
});

afterEach(() => {
  cleanup();
  removeAll();
  cancelPlacing();
  uploads.length = 0;
  urls.clear();
  WorkerInThisThread.started.length = 0;
  vi.unstubAllGlobals();
});

describe('a scan dropped on the viewer', () => {
  it('opens several files as one layer, which is not an IFC', async () => {
    const { text, failed } = await drop(scanFixture('east.las', { epsgCode }), scanFixture('WEST.LAS', { epsgCode }));

    expect({ text, failed }).toEqual({
      text: `east.las and 1 more: ${(2 * POINTS_PER_SIDE ** 2).toLocaleString()} points`,
      failed: false,
    });
    expect(models().layers).toHaveLength(1);
    expect(models().layers[0]).toMatchObject({ name: 'east.las and 1 more', url: scans()[0].drawn.url, isLocalScan: true });
    expect(isLocalIfcLayer(models().layers[0])).toBe(false);
    expect(useAppStore.getState().activePanel).toBe('localScan');
  });

  it('names a file in another coordinate system that is left out', async () => {
    const { text } = await drop(scanFixture('east.las', { epsgCode }), scanFixture('feet.las', { epsgCode: 2992 }));
    expect(text).toContain('Left out, in another coordinate system than the first file: feet.las.');
  });

  it('without a coordinate system is placed by a click and a projection', async () => {
    const { text } = await drop(scanFixture('scan.las'));
    expect(text).toContain('click the map to place it. The file does not say where it was scanned.');
    expect(models().layers).toEqual([]);

    await findProjections(MUNICH);
    const { chosen } = useLocalScanStore.getState().scanToPlace!;
    expect(chosen!.systems.map(({ code }) => code)).toContain(epsgCode);
    expect(chosen!.kilometresAway).toBeLessThan(1);
    await placeLocalScan(epsgCode);

    expect(useLocalScanStore.getState().scanToPlace).toBeNull();
    expect(models().layers).toHaveLength(1);
    expect(scans()[0].chosenEpsgCode).toBe(epsgCode);
  });

  it('ends its worker when its place is not chosen', async () => {
    await drop(scanFixture('scan.las'));
    cancelPlacing();
    expect(WorkerInThisThread.started.map(({ isTerminated }) => isTerminated)).toEqual([true]);
    expect(models().layers).toEqual([]);
  });

  it('is refused while another one waits for its place', async () => {
    await drop(scanFixture('first.las'));
    expect(await drop(scanFixture('second.las', { epsgCode }))).toEqual({
      text: 'Finish or cancel first.las first, then open second.las.',
      failed: true,
    });
    expect(WorkerInThisThread.started).toHaveLength(1);
  });

  it('says why a file is not a scan', async () => {
    const { text, failed } = await drop(new (scanFixture('a.las').constructor as typeof File)([], 'broken.las'));
    expect(failed).toBe(true);
    expect(text).toMatch(/^broken\.las: /);
    expect(WorkerInThisThread.started[0].isTerminated).toBe(true);
  });

  it('ends its worker and releases every blob url when removed, and undo leaves no layer', async () => {
    await drop(scanFixture('scan.las', { epsgCode }));
    expect(urls.size).toBeGreaterThan(1);

    changeLayers(removeAll);

    expect(urls.size).toBe(0);
    expect(WorkerInThisThread.started[0].isTerminated).toBe(true);
    expect(scans()).toEqual([]);
    expect(useAppStore.getState().activePanel).toBeNull();
    useLayerHistoryStore.getState().undo();
    expect(models().layers).toEqual([]);
  });

  it('is left out of projects, live maps and the page catalogue', async () => {
    const server = new FakeAgoraServer();
    server.install();
    const stopBridge = startDocumentBridge();
    useLiveStore.getState().connect({ documentId: 'doc-1', token: 'jwt-token', role: 'edit' });
    server.accept();
    models().putLayer({ id: 'shared', name: 'shared', url: '/tiles/v1/assets/a/tileset.json', visible: true });
    await drop(scanFixture('scan.las', { epsgCode }));

    expect(serializeProject('site').tiles3dLayers?.map(({ id }) => id)).toEqual(['shared']);
    expect(Object.keys(useLiveStore.getState().document.layers)).toEqual(['shared']);
    expect(describedLayers()).toContainEqual(
      expect.objectContaining({ name: 'scan.las', problem: 'It is a file in this browser.' }),
    );

    stopBridge();
    useLiveStore.getState().disconnect();
    server.restore();
  });
});

const show = (element: React.ReactNode) => render(<MantineProvider>{element}</MantineProvider>);

it('has a row with its actions, and a panel with its colours', async () => {
  await drop(scanFixture('scan.las', { epsgCode }));
  useAppStore.getState().setActivePanel(null);
  show(<LayerManager />);
  const row = screen.getByTestId('tiles3d-layer-row');
  expect(row).toHaveTextContent('Local scan');
  fireEvent.click(row);
  for (const name of ['Zoom to', 'Upload', 'Remove']) expect(screen.getByRole('button', { name })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Colours and points' }));
  expect(useAppStore.getState().activePanel).toBe('localScan');

  cleanup();
  show(<LocalScanPanel onClose={() => {}} />);
  fireEvent.click(screen.getByRole('radio', { name: 'Class' }));
  expect(scans()[0].colorMode).toBe('class');
  expect(screen.getByTestId('scan-classes')).toHaveTextContent('Ground75.0%Building25.0%');
});

it('sends its files with the chosen system, once each, and is replaced by their tiles', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ status: 'ready', tile_key: 'k' }));
  await drop(scanFixture('east.las'), scanFixture('west.las'));
  await placeLocalScan(epsgCode);
  show(<LayerManager />);
  fireEvent.click(screen.getByTestId('tiles3d-layer-row'));
  fireEvent.click(screen.getByRole('button', { name: 'Upload' }));

  await uploadOfferedScan();
  expect(useScanUploadStore.getState()).toMatchObject({ isUploading: false, problem: 'Your storage is full.' });
  await uploadOfferedScan();

  expect(uploads.map((form) => [form.get('name'), form.get('crs')])).toEqual([
    ['east.las', `EPSG:${epsgCode}`],
    ['west.las', `EPSG:${epsgCode}`],
    ['west.las', `EPSG:${epsgCode}`],
  ]);
  await vi.waitFor(() => expect(models().layers.map(({ id }) => id)).toEqual(['asset-1', 'asset-3']));
  expect(scans()).toEqual([]);
});
