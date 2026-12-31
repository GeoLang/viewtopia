import { zipSync, strToU8 } from 'fflate';
import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const importVectorFiles = vi.hoisted(() => vi.fn());
vi.mock('../../src/duckdb/importVector', () => ({ importVectorFiles }));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

import { useAuthStore } from '../../src/features/auth/store';
import { GisProjectReport } from '../../src/features/gisProject/GisProjectReport';
import { useGisProjectStore } from '../../src/features/gisProject/store';
import { importFiles } from '../../src/lib/importFiles';
import { useAgentLayerStore } from '../../src/store/agentLayers';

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
const red = { type: 'CIMSymbolReference', symbol: { type: 'CIMLineSymbol', symbolLayers: [{ type: 'CIMSolidStroke', color: { type: 'CIMRGBColor', values: [255, 0, 0, 100] } }] } };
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

let conversions: FormData[];

function answer(url: string, init?: RequestInit): Response {
  const { pathname, searchParams } = new URL(url, 'http://localhost');
  if (pathname === '/tiles/v1/geodatabases/geopackage') {
    conversions.push(init?.body as FormData);
    return new Response('geopackage');
  }
  if (pathname === '/FeatureServer/0') return Response.json({ maxRecordCount: 1 });
  if (pathname !== '/FeatureServer/0/query') return new Response(null, { status: 404 });
  if (searchParams.get('returnCountOnly')) return Response.json({ count: 2 });
  const isFirstPage = searchParams.get('resultOffset') === '0';
  return Response.json({ ...collection(point({ page: isFirstPage ? 1 : 2 })), properties: { exceededTransferLimit: isFirstPage } });
}

const importProject = (...files: File[]) => act(() => importFiles([new File([PROJECT], 'town.mapx'), ...files], vi.fn()));
const layerNames = () => useAgentLayerStore.getState().layers.map(({ name }) => name);
const states = () => screen.getAllByTestId('gis-project-layer').map((line) => line.dataset.state);

beforeEach(() => {
  conversions = [];
  importVectorFiles.mockReset();
  importVectorFiles.mockImplementation(async (_files: File[], _target: undefined, wanted: string) => ({
    layers: [{ name: wanted, tableName: wanted, geojson: collection(point({ lanes: 2 })) }],
    problems: [],
  }));
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => answer(url, init));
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

  const zip = zipSync({ 'town.gdb/a00000001.gdbtable': strToU8('table'), 'town.gdb/gdb': strToU8('gdb') });
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [new File([zip as BlobPart], 'town.gdb.zip')] } });
  await waitFor(() => expect(states()).toEqual(['onMap', 'onMap', 'onMap']));

  // the last layer is drawn on top
  expect(layerNames()).toEqual(['parcels', 'trees', 'roads']);
  expect(conversions).toHaveLength(1);
  expect(conversions[0].getAll('layer').sort()).toEqual(['parcels', 'roads']);
});

it('matches the column and the numbers of the data, which ArcGIS writes in its own case and as text', async () => {
  await importProject(new File(['x'], 'roads.gpkg'));
  const roads = useAgentLayerStore.getState().layers.find(({ name }) => name === 'roads');
  expect(roads?.symbology).toMatchObject({ field: 'lanes', categories: [{ value: 2, color: '#ff0000' }] });
  expect(roads?.geojson.features[0].properties?.['marker-color']).toBe('#ff0000');
});

it('shows why a service is not on the map and draws the rest', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ error: { message: 'Token Required' } }));
  await importProject(new File(['x'], 'roads.gpkg'));
  expect(states()).toEqual(['onMap', 'leftOut', 'onMap']);
  expect(screen.getByText(/The service refused: Token Required/)).toBeInTheDocument();
});
