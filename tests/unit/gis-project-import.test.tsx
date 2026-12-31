import { readFileSync } from 'node:fs';
import { unzipSync, zipSync } from 'fflate';
import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const importVectorFiles = vi.hoisted(() => vi.fn());
const uploadForm = vi.hoisted(() => vi.fn());
vi.mock('../../src/lib/uploadForm', () => ({ uploadForm }));
vi.mock('../../src/duckdb/importVector', () => ({ importVectorFiles }));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

import { useAuthStore } from '../../src/features/auth/store';
import { GisProjectReport } from '../../src/features/gisProject/GisProjectReport';
import { useGisProjectStore } from '../../src/features/gisProject/store';
import { importFiles } from '../../src/lib/importFiles';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { layerOrder } from '../../src/store/layerOrder';
import { useOgcLayerStore } from '../../src/store/ogcLayers';
import { initSync as initProjicio } from '../../src/overlay/wasm/projicio_wasm';
import { writeArrayBuffer } from 'geotiff';
import { geodatabaseZip, stubGeodatabaseWorker } from './geodatabase-setup';

window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const point = (properties: object): GeoJSON.Feature => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [7.5, 46.5] },
  properties: { ...properties },
});
const collection = (...features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });

const cimLayer = (name: string, dataConnection: object, renderer: object) => ({
  type: 'CIMFeatureLayer',
  name,
  uRI: `CIMPATH=${name}.json`,
  visibility: true,
  featureTable: { dataConnection },
  renderer,
});
const red = { type: 'CIMSymbolReference', symbol: { type: 'CIMLineSymbol', symbolLayers: [{ type: 'CIMSolidStroke', width: 3, color: { type: 'CIMRGBColor', values: [255, 0, 0, 100] } }] } };
const gdb = (dataset: string) => ({ workspaceConnectionString: 'DATABASE=..\\town.gdb', workspaceFactory: 'FileGDB', dataset });
const service = { workspaceConnectionString: 'URL=https://gis.example/FeatureServer', workspaceFactory: 'FeatureService', dataset: '0' };
const LAYERS = [
  cimLayer('roads', gdb('roads'), {
    type: 'CIMUniqueValueRenderer',
    fields: ['Lanes'],
    groups: [{ classes: [{ values: [{ fieldValues: ['2'] }], symbol: red }] }],
  }),
  cimLayer('trees', service, { type: 'CIMSimpleRenderer', symbol: red }),
  cimLayer('parcels', gdb('parcels'), { type: 'CIMSimpleRenderer', symbol: red }),
];
const PROJECT = JSON.stringify({
  type: 'CIMMapDocument',
  version: '3.6.0',
  mapDefinition: { name: 'Town', layers: LAYERS.map(({ uRI }) => uRI) },
  layerDefinitions: LAYERS,
});

function answer(url: string): Response {
  const { pathname, searchParams } = new URL(url, 'http://localhost');
  if (pathname === '/FeatureServer/0') return Response.json({ maxRecordCount: 1 });
  if (pathname !== '/FeatureServer/0/query') return new Response(null, { status: 404 });
  if (searchParams.get('returnCountOnly')) return Response.json({ count: 2 });
  const isFirstPage = searchParams.get('resultOffset') === '0';
  return Response.json({ ...collection(point({ page: isFirstPage ? 1 : 2 })), properties: { exceededTransferLimit: isFirstPage } });
}

const importProject = (...files: File[]) => act(() => importFiles([new File([PROJECT], 'town.mapx'), ...files], vi.fn()));
const layerNames = () => useAgentLayerStore.getState().layers.map(({ name }) => name);
const drawnNames = () => {
  const layers = [...useAgentLayerStore.getState().layers, ...useOgcLayerStore.getState().layers];
  return layerOrder().map((id) => layers.find((layer) => layer.id === id)?.name);
};
const states = () => screen.getAllByTestId('gis-project-layer').map((line) => line.dataset.state);

beforeEach(() => {
  importVectorFiles.mockReset();
  importVectorFiles.mockImplementation(async (_files: File[], _target: undefined, wanted: string) => ({
    layers: [{ name: wanted, tableName: wanted, geojson: collection(point({ lanes: 2 })) }],
    problems: [],
  }));
  vi.stubGlobal('fetch', async (url: string) => answer(url));
  useAuthStore.setState({ token: 'jwt', loggedIn: true });
  useAgentLayerStore.setState({ layers: [] });
  render(
    <MantineProvider env="test">
      <GisProjectReport />
    </MantineProvider>,
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  act(() => useGisProjectStore.setState({ project: null, rows: [], files: [] }));
});

it('draws what it can, names the missing files, and takes them later in the order of the project', async () => {
  await importProject();
  expect(layerNames()).toEqual(['trees']);
  expect(useAgentLayerStore.getState().layers[0].geojson.features).toHaveLength(2);
  expect(states()).toEqual(['missingFile', 'onMap', 'missingFile']);
  expect(screen.getByText('Needs the file town.gdb, layer roads')).toBeInTheDocument();

  stubGeodatabaseWorker();
  initProjicio({ module: readFileSync('src/overlay/wasm/projicio_wasm_bg.wasm') });
  const entries = Object.entries(unzipSync(geodatabaseZip('fixture'))).filter(([path]) => !path.endsWith('/'));
  const zip = zipSync(Object.fromEntries(entries.map(([path, bytes]) => [path.replace('fixture.gdb', 'town.gdb'), bytes])));
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File([zip as BlobPart], 'town.gdb.zip')] } });
  await waitFor(() => expect(states()).toEqual(['onMap', 'onMap', 'onMap']));

  // the last layer is drawn on top
  expect(drawnNames()).toEqual(['parcels', 'trees', 'roads']);
  const roads = useAgentLayerStore.getState().layers.find(({ name }) => name === 'roads');
  expect(roads?.symbology).toMatchObject({ field: 'lanes', categories: [{ value: 2, color: '#ff0000' }] });
  expect(useAgentLayerStore.getState().layers.find(({ name }) => name === 'parcels')?.geojson.features).toHaveLength(3);
});

it('matches the column and the numbers of the data, which ArcGIS writes in its own case and as text', async () => {
  await importProject(new File(['x'], 'roads.gpkg'));
  const roads = useAgentLayerStore.getState().layers.find(({ name }) => name === 'roads');
  expect(roads?.symbology).toMatchObject({ field: 'lanes', categories: [{ value: 2, color: '#ff0000', lineWidth: 4 }] });
  expect(roads?.geojson.features[0].properties?.['marker-color']).toBe('#ff0000');
});

it('shows why a service is not on the map and draws the rest', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ error: { message: 'Token Required' } }));
  await importProject(new File(['x'], 'roads.gpkg'));
  expect(states()).toEqual(['onMap', 'leftOut', 'onMap']);
  expect(screen.getByText(/The service refused: Token Required/)).toBeInTheDocument();
});

const rasterLayer = (id: string, file: string) => `<maplayer type="raster"><id>${id}</id><layername>${id}</layername>
<datasource>./data/${file}</datasource><provider>gdal</provider><srs><spatialrefsys><authid>EPSG:32632</authid></spatialrefsys></srs>
<pipe><rasterrenderer type="singlebandgray" grayBand="1" opacity="0.5"/></pipe></maplayer>`;
const RASTER_IDS = ['depth', 'photo', 'relief'];
const RASTER_PROJECT = `<qgis version="3.40.1"><layer-tree-group>
${RASTER_IDS.map((id) => `<layer-tree-layer id="${id}" name="${id}" checked="Qt::Checked"/>`).join('')}
</layer-tree-group><projectlayers>${rasterLayer('depth', 'depth.tif')}${rasterLayer('photo', 'photo.jpg')}${rasterLayer('relief', 'relief.asc')}</projectlayers></qgis>`;

function takeUploads(): Record<string, FormData> {
  const uploaded: Record<string, FormData> = {};
  uploadForm.mockReset();
  uploadForm.mockImplementation(async (url: string, form: FormData) => {
    expect(url).toBe('/tiles/v1/assets');
    const id = String(form.get('name')).split('.')[0];
    uploaded[id] = form;
    return { id };
  });
  vi.stubGlobal('fetch', async (url: string) =>
    url.endsWith('tilejson.json?tile_key=k') ? Response.json({ bounds: [7, 46, 8, 47] }) : Response.json({ tile_key: 'k' }),
  );
  useOgcLayerStore.setState({ layers: [] });
  return uploaded;
}

const placedTiff = () =>
  new File([writeArrayBuffer(new Uint8Array(4), { width: 2, height: 2, ModelPixelScale: [1, 1, 0], ModelTiepoint: [0, 0, 0, 7, 47, 0], GeographicTypeGeoKey: 4326 } as never) as BlobPart], 'depth.tif');

it('uploads rasters with their colours and placement, and stacks a late one where the project has it', async () => {
  const uploaded = takeUploads();
  const beside = [new File(['1\n0\n0\n-1\n0\n0'], 'photo.jgw'), new File(['x'], 'photo.jpg'), placedTiff()];
  await act(() => importFiles([new File([RASTER_PROJECT], 'flood.qgs'), ...beside], vi.fn()));
  expect(states()).toEqual(['onMap', 'onMap', 'missingFile']);

  expect(JSON.parse(String(uploaded.depth.get('style')))).toEqual({ kind: 'stretch', band: 1, colors: ['000000ff', 'ffffffff'], clear: [] });
  expect(uploaded.depth.get('asset_type')).toBe('imagery');
  expect(uploaded.depth.has('crs')).toBe(false);
  expect(uploaded.photo.get('world_file')).toContain('-1');
  expect(uploaded.photo.get('crs')).toBe('EPSG:32632');

  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File(['ncols 1'], 'relief.asc'), new File(['PROJCS'], 'relief.prj')] } });
  await waitFor(() => expect(states()).toEqual(['onMap', 'onMap', 'onMap']));
  expect(uploaded.relief.get('name')).toBe('relief.zip');
  expect(uploaded.relief.has('crs')).toBe(false);

  // the last layer is drawn on top
  expect(drawnNames()).toEqual(['relief', 'photo', 'depth']);
  expect(useOgcLayerStore.getState().layers.find(({ name }) => name === 'depth')).toMatchObject({ type: 'xyz', opacity: 0.5, url: '/tiles/v1/assets/depth/imagery/{z}/{x}/{y}.png?tile_key=k' });
});

it('shows why a raster is not on the map', async () => {
  takeUploads();
  uploadForm.mockRejectedValue(new Error('EPSG:1 is not known'));
  await act(() => importFiles([new File([RASTER_PROJECT], 'flood.qgs'), placedTiff()], vi.fn()));
  expect(states()).toEqual(['leftOut', 'missingFile', 'missingFile']);
  expect(screen.getByText(/EPSG:1 is not known/)).toBeInTheDocument();
});
