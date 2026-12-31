import { readFileSync } from 'node:fs';
import { unzipSync, zipSync } from 'fflate';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

import { notifications } from '@mantine/notifications';
import { useLayerChoiceStore } from '../../src/features/geodatabase/layerChoice';
import { importFiles, type ImportStatus } from '../../src/lib/importFiles';
import { initSync as initProjicio } from '../../src/overlay/wasm/projicio_wasm';
import { geodatabaseZip, stubGeodatabaseWorker } from './geodatabase-setup';

beforeAll(() => {
  initProjicio({ module: readFileSync('src/overlay/wasm/projicio_wasm_bg.wasm') });
});
beforeEach(() => {
  vi.mocked(notifications.show).mockClear();
  stubGeodatabaseWorker();
});
afterEach(() => vi.unstubAllGlobals());

async function imported(files: File[]) {
  const layers: Record<string, GeoJSON.Feature[]> = {};
  let status: ImportStatus | null = null;
  await importFiles(
    files,
    (name, { features }) => {
      layers[name] = features;
    },
    (reported) => {
      status = reported;
    },
  );
  return { layers, status: status as ImportStatus | null };
}

const zipFile = (name: string) => new File([geodatabaseZip(name) as BlobPart], `${name}.gdb.zip`);
const notices = () => vi.mocked(notifications.show).mock.calls.map(([{ message }]) => message);

const positionsOf = ({ geometry }: GeoJSON.Feature): number[][] => {
  const numbers = (geometry as GeoJSON.MultiPolygon).coordinates.flat(9) as number[];
  return numbers.flatMap((_, at) => (at % 2 === 0 ? [numbers.slice(at, at + 2)] : []));
};

it('draws every layer of a zipped geodatabase in longitude and latitude', async () => {
  const { layers, status } = await imported([zipFile('fixture')]);
  expect(status).toEqual({ text: 'parcels: 3 features, roads: 1 features', failed: false });
  expect(layers.roads[0].properties).toEqual({ OBJECTID: 1, lanes: 2 });
  const [longitude, latitude] = (layers.roads[0].geometry as GeoJSON.MultiLineString).coordinates[0][0];
  // the utm 32n point 500000, 5000000 of the fixture, as gdal converts it
  expect(longitude).toBeCloseTo(9, 9);
  expect(latitude).toBeCloseTo(45.153477183, 8);
  expect(layers.parcels.map(({ id }) => id)).toEqual([1, 3, 4]);
  expect(layers.parcels[0].properties).toMatchObject({ name: 'lake', code: 7, area: 9600, surveyed: '2024-03-09T14:30:05+00:00' });
});

const folderFiles = (name: string) =>
  Object.entries(unzipSync(geodatabaseZip(name)))
    .filter(([path]) => !path.endsWith('/'))
    .map(([path, bytes]) => {
      const file = new File([bytes as BlobPart], path.split('/').pop() as string);
      return Object.defineProperty(file, 'webkitRelativePath', { value: `data/${path}` }) as File;
    });

it('draws a dropped .gdb folder beside another file', async () => {
  const point = { type: 'Feature', geometry: { type: 'Point', coordinates: [9, 45] }, properties: {} };
  const other = new File([JSON.stringify({ type: 'FeatureCollection', features: [point] })], 'gate.geojson');
  const { layers } = await imported([...folderFiles('fixture'), other]);
  expect(Object.keys(layers)).toEqual(['parcels', 'roads', 'gate.geojson']);
});

it('reads a zip whose geodatabase has no folder', async () => {
  const flat = Object.entries(unzipSync(geodatabaseZip('fixture'))).filter(([path]) => !path.endsWith('/'));
  const zip = zipSync(Object.fromEntries(flat.map(([path, bytes]) => [path.split('/')[1], bytes])));
  const { layers } = await imported([new File([zip as BlobPart], 'town.gdb.zip')]);
  expect(Object.keys(layers)).toEqual(['parcels', 'roads']);
});

it('draws arcs as segments of at most four degrees', async () => {
  const { layers } = await imported([zipFile('curves')]);
  expect(Object.keys(layers)).toHaveLength(7);
  const [halfCircle] = layers.arcs;
  expect(positionsOf(halfCircle)).toHaveLength(46);
});

it('draws multipatches as polygons with their heights', async () => {
  const { layers } = await imported([zipFile('multipatch')]);
  expect(Object.keys(layers).sort()).toEqual(['mixed', 'single', 'solids', 'tins']);
  for (const { geometry } of Object.values(layers).flat()) {
    expect(geometry.type).toBe('MultiPolygon');
    expect((geometry as GeoJSON.MultiPolygon).coordinates[0][0][0]).toHaveLength(3);
  }
});

it('reads layers whose system also has heights', async () => {
  const { layers } = await imported([zipFile('compound')]);
  expect((layers.gauges[0].geometry as GeoJSON.Point).coordinates[0]).toBeCloseTo(-69.5, 5);
  const [longitude, latitude] = (layers.benchmarks[0].geometry as GeoJSON.Point).coordinates;
  expect(longitude).toBeCloseTo(10.29, 1);
  expect(latitude).toBeCloseTo(46.04, 1);
});

it('names the tables without geometry and the empty layers', async () => {
  const { layers, status } = await imported([zipFile('items')]);
  expect(layers).toEqual({});
  expect(status?.failed).toBe(true);
  expect(notices()).toEqual([
    'items — tables without geometry are left out: deeds, owners, surveys, parcels__ATTACH, parcel_surveys',
    'items — layers without features are left out: parcels',
  ]);
});

function filesWithLastTableOf(name: string, megabytes: number): File[] {
  const files = folderFiles(name);
  const [last] = files.filter((file) => file.name.endsWith('.gdbtable')).sort((one, other) => other.name.localeCompare(one.name));
  Object.defineProperty(last, 'size', { value: megabytes * 2 ** 20 });
  return files;
}

it('asks which layers of a large geodatabase to open', async () => {
  const { layers, status } = await imported(filesWithLastTableOf('fixture', 60));
  expect(layers).toEqual({});
  expect(status).toEqual({ text: 'fixture: choose its layers in the dialog', failed: false });
  const { waiting, finishFirst } = useLayerChoiceStore.getState();
  expect(waiting).toHaveLength(1);
  const [{ layers: listed, open }] = waiting;
  expect(listed.map(({ name }) => name)).toEqual(['parcels', 'roads']);
  expect(Math.max(...listed.map(({ byteSize }) => byteSize))).toBe(60 * 2 ** 20);
  await open(listed.filter(({ name }) => name === 'parcels'));
  expect(Object.keys(layers)).toEqual(['parcels']);
  finishFirst();
});

it('refuses a layer that does not fit into the memory of a browser', async () => {
  const { layers } = await imported(filesWithLastTableOf('fixture', 201));
  const { waiting, finishFirst } = useLayerChoiceStore.getState();
  await waiting[0].open(waiting[0].layers);
  finishFirst();
  expect(Object.keys(layers)).toHaveLength(1);
  expect(notices().at(-1)).toContain('it has 201 MB, and the browser reads layers of up to 160 MB');
});

it('neither reads nor counts a large table without geometry', async () => {
  await imported(filesWithLastTableOf('items', 900));
  expect(useLayerChoiceStore.getState().waiting).toEqual([]);
  expect(notices()[0]).toContain('tables without geometry are left out: deeds, owners, surveys, parcels__ATTACH, parcel_surveys');
  expect(notices()).toHaveLength(2);
});

it('names a layer that is damaged and draws the others', async () => {
  const entries = unzipSync(geodatabaseZip('fixture'));
  const [roads] = Object.keys(entries).filter((path) => path.endsWith('.gdbtable')).sort().slice(-1);
  entries[roads] = entries[roads].slice(0, 40);
  const { layers, status } = await imported([new File([zipSync(entries) as BlobPart], 'fixture.gdb.zip')]);
  expect(Object.keys(layers)).toHaveLength(1);
  expect(status?.failed).toBe(false);
  expect(notices().at(-1)).toMatch(/run past the 40 bytes/);
});
