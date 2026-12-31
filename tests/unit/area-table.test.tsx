import '@testing-library/jest-dom/vitest';
import { MantineProvider } from '@mantine/core';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../../src/duckdb/importVector', () => ({ importVectorFiles: vi.fn() }));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

import { notifications } from '@mantine/notifications';
import { AreaTableDialog } from '../../src/features/areaTable/AreaTableDialog';
import { areaCodeOf, cellNumber } from '../../src/features/areaTable/areaTable';
import { useAreaTableStore } from '../../src/features/areaTable/store';
import { parseCsv } from '../../src/lib/csv';
import { importFiles, type ImportStatus } from '../../src/lib/importFiles';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { CENSUS, INSEE, WORLD_BANK, ZUG } from '../areaCsvExtracts';
import { COUNTIES, COUNTRIES, FORMER_COUNTIES, REGIONS_2021, REGIONS_2024, STATES } from '../statisticsOffices';

window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
window.HTMLElement.prototype.scrollIntoView = vi.fn();
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

function outlinesAt(address: string): unknown {
  if (address.includes('cdn.jsdelivr.net')) return COUNTRIES;
  if (address.includes('NUTS_RG')) return address.includes('2024') ? REGIONS_2024 : REGIONS_2021;
  if (address.includes('/MapServer/9/')) return STATES;
  if (address.includes('/MapServer/13/')) return address.includes('ACS2018') ? FORMER_COUNTIES : COUNTIES;
  throw new Error(`no answer for ${address}`);
}

beforeEach(() => {
  vi.stubGlobal('fetch', async (address: string) => new Response(JSON.stringify(outlinesAt(address))));
  useAreaTableStore.setState({ waiting: [] });
  useAgentLayerStore.setState({ layers: [] });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function drop(name: string, lines: string[]) {
  const statuses: ImportStatus[] = [];
  const onImport = vi.fn();
  render(
    <MantineProvider>
      <AreaTableDialog />
    </MantineProvider>,
  );
  await act(() => importFiles([new File([lines.join('\n')], name)], onImport, (status) => statuses.push(status)));
  return { statuses, onImport };
}

const box = (label: string) => screen.findByRole<HTMLInputElement>('combobox', { name: label });
const matches = async () => (await screen.findByTestId('area-table-matches')).textContent;

async function choose(label: string, option: string) {
  const input = await box(label);
  fireEvent.click(input);
  const list = document.getElementById(input.getAttribute('aria-controls')!)!;
  fireEvent.click(await within(list).findByText(option));
}

function added() {
  fireEvent.click(screen.getByRole('button', { name: 'Add to map' }));
  return useAgentLayerStore.getState().layers.at(-1)!;
}

it('codes compare equal after a spreadsheet, pandas or the census changed them', () => {
  expect(['01001', '1001', '1001.0', ' 01001 ', '0500000US01001'].map(areaCodeOf)).toEqual(Array(5).fill('1001'));
  expect(areaCodeOf('sw1a 1aa')).toBe('SW1A1AA');
  expect(areaCodeOf("Côte d'Ivoire")).toBe(areaCodeOf("COTE D'IVOIRE"));
  expect(areaCodeOf('0')).toBe('0');
});

it('numbers with groups of digits, currencies and percent signs are read', () => {
  expect(['37,410', '7.47%', '$1,200.50', '-3', 'n/a', ''].map(cellNumber)).toEqual([37410, 7.47, 1200.5, -3, null, null]);
});

it('counties whose numbers lost the leading zero become a coloured layer', async () => {
  const { statuses, onImport } = await drop('votes.csv', [
    ',votes,share,county_name,combined_fips',
    '0,"5,908",49.5%,Autauga County,1001',
    '1,"18,409",57.1%,Baldwin County,1003',
    '2,300,60%,Fairfield County,9001',
    '3,200,61%,Shannon County,46113',
    '4,100,62%,Denali,2068',
    '5,20,63%,Nowhere County,1999',
    '6,n/a,64%,Barbour County,1005',
  ]);
  expect(statuses).toEqual([{ text: 'votes.csv: no coordinates, choose its areas in the dialog', failed: false }]);
  expect(onImport).not.toHaveBeenCalled();

  expect(await matches()).toBe('5 of 6 rows matched an area1 row without a number in votes left outNot matched:1999 Nowhere County');
  expect(await box('Column with the areas')).toHaveValue('combined_fips');
  expect(await box('Kind of area')).toHaveValue('US counties, FIPS numbers');
  expect(await box('Values')).toHaveValue('votes');

  const layer = added();
  expect(layer.name).toBe('votes: votes');
  expect(layer.attribution).toBe('U.S. Census Bureau');
  expect(layer.symbology).toMatchObject({ kind: 'graduated', field: 'votes' });
  expect(layer.geojson.features).toHaveLength(5);
  expect(layer.geojson.features[0].properties).toMatchObject({ area: 'Autauga County', votes: 5908, share: 49.5, combined_fips: '1001' });
  expect(layer.geojson.features[0].properties?.fill).toBeDefined();
  expect(vi.mocked(notifications.show).mock.lastCall?.[0].message).toBe('votes: 5 of 6 rows matched an area');
  expect(useAreaTableStore.getState().waiting).toEqual([]);
});

const LONG_TABLE = [
  'geo,sex,TIME_PERIOD,OBS_VALUE',
  ...['DE11', 'FR10', 'ITC4', 'ITZZ'].flatMap((region, at) =>
    ['F', 'M', 'T'].flatMap((sex, sexAt) => ['2022', '2023'].map((year) => `${region},${sex},${year},${Number(year) - 2020 + at * 10 + sexAt * 100}`)),
  ),
  'DE11,T,2024,1',
];

it('a table with a row for each year and sex is drawn for one of each, with the notice of the region outlines', async () => {
  await drop('unemployment.csv', LONG_TABLE);
  expect(await matches()).toBe('3 of 4 rows matched an areaNot matched:ITZZ');
  expect(screen.getByTestId('area-table')).toHaveTextContent('non-commercial purposes only');
  expect(await box('Year or period')).toHaveValue('2023 (4 areas)');
  expect(await box('sex')).toHaveValue('T');

  await choose('Year or period', '2022 (4 areas)');
  await choose('sex', 'M');
  const layer = added();
  expect(layer.name).toBe('2022 OBS_VALUE, M: unemployment');
  expect(layer.attribution).toBe('© EuroGeographics for the administrative boundaries');
  expect(layer.geojson.features.map(({ properties }) => properties?.OBS_VALUE)).toEqual([102, 112, 122]);
});

it('the column and the kind of area can be changed', async () => {
  await drop('population.csv', ['state,number,population,area', 'Alabama,1,5,50', 'Alaska,2,7,60', 'Wyoming,56,9,70']);
  expect(await box('Column with the areas')).toHaveValue('state');
  await choose('Column with the areas', 'number');
  expect(await box('Kind of area')).toHaveValue('US states, FIPS numbers');
  expect(await matches()).toBe('3 of 3 rows matched an area');
  await choose('Kind of area', 'Countries, 3-letter codes');
  expect(await matches()).toContain('0 of 3 rows matched an area');
  expect(screen.getByRole('button', { name: 'Add to map' })).toBeDisabled();
  await choose('Kind of area', 'US states, FIPS numbers');
  await choose('Values', 'area');
  expect(added().symbology).toMatchObject({ field: 'area' });
});

const square = (west: number): GeoJSON.Polygon => ({ type: 'Polygon', coordinates: [[[west, 40], [west + 1, 40], [west + 1, 41], [west, 40]]] });

it('postcodes are joined to a polygon layer that is on the map', async () => {
  const features = ['01067', '01069', '10115'].map(
    (plz, at): GeoJSON.Feature => ({ type: 'Feature', geometry: square(at), properties: { id: at, plz, town: `Town ${at}` } }),
  );
  useAgentLayerStore.getState().addLayer({ id: 'postcodes', name: 'Postcodes', geojson: { type: 'FeatureCollection', features }, attribution: 'City' });
  await drop('rents.csv', ['postcode,rent', '1067,9.5', '1069,10', '10115,15', '99999,1']);
  expect(await matches()).toBe('3 of 4 rows matched an areaNot matched:99999');
  expect(await box('Kind of area')).toHaveValue('Postcodes');
  expect(await box('Column of the layer')).toHaveValue('plz');

  await choose('Column of the layer', 'town');
  expect(await matches()).toContain('0 of 4 rows');
  await choose('Column of the layer', 'plz');
  await matches();
  const layer = added();
  expect(layer.attribution).toBe('City');
  expect(layer.geojson.features.map(({ properties }) => [properties?.plz, properties?.town, properties?.rent])).toEqual([
    ['01067', 'Town 0', 9.5],
    ['01069', 'Town 1', 10],
    ['10115', 'Town 2', 15],
  ]);
  expect(useAgentLayerStore.getState().layers).toHaveLength(2);
});

it('a layer with all the codes comes before a column of small counts, and years are not compared with row numbers', async () => {
  const features = ['10001', '10002', '10003', '10004'].map(
    (zip, at): GeoJSON.Feature => ({ type: 'Feature', geometry: square(at), properties: { row: 2020 + at, zip } }),
  );
  useAgentLayerStore.getState().addLayer({ id: 'zips', name: 'Zips', geojson: { type: 'FeatureCollection', features } });
  await drop('cases.csv', ['year,cases,zip', '2020,1,10001', '2021,2,10002', '2022,56,10003', '2023,2,10004']);
  await matches();
  expect(await box('Kind of area')).toHaveValue('Zips');
  expect(await box('Column with the areas')).toHaveValue('zip');
  expect(await box('Column of the layer')).toHaveValue('zip');
});

it('a file without known areas offers the choice and adds nothing by itself', async () => {
  await drop('notes.csv', ['colour,size', 'red,4', 'blue,5']);
  expect(await screen.findByText(/no column has the codes of areas known here/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Add to map' })).toBeDisabled();
  fireEvent.click(within(screen.getByTestId('area-table')).getByRole('button', { name: 'Cancel' }));
  expect(useAreaTableStore.getState().waiting).toEqual([]);
});

it('outlines that cannot be read are named, and the others are still compared', async () => {
  vi.resetModules();
  const { findAreas } = await import('../../src/features/areaTable/findAreas');
  const { KNOWN_AREAS } = await import('../../src/features/areaTable/areaSources');
  const { areaTable } = await import('../../src/features/areaTable/areaTable');
  vi.stubGlobal('fetch', async (address: string) =>
    address.includes('tigerweb') ? new Response('', { status: 503 }) : new Response(JSON.stringify(outlinesAt(address))),
  );
  const table = areaTable('a.csv', parseCsv('code\nDE\nFR\nEL'));
  const { found, failures } = await findAreas(table, KNOWN_AREAS);
  expect(found.map(({ source, matchedCount }) => [source.id, matchedCount])).toEqual([['country-2', 3]]);
  expect(failures).toEqual(['US states, 2-letter codes: The portal answered HTTP 503']);
});

it('a world bank download is drawn for its newest full year, without the lines above its header', async () => {
  await drop('API_SP.DYN.LE00.IN.csv', [WORLD_BANK]);
  expect(await matches()).toBe('3 of 4 rows matched an area1 row without a number in 2024 left outNot matched:WLD World');
  expect(screen.getByTestId('area-table-format')).toHaveTextContent('2 rows above the header left out.');
  expect(await box('Column with the areas')).toHaveValue('Country Code');
  expect(added().geojson.features.map(({ properties }) => [properties?.['Country Name'], properties?.['2024']])).toEqual([
    ['Germany', 80.7926829268293],
    ['France', 82.9804878048781],
    ['Greece', 81.8390243902439],
  ]);
});

it('an insee file with semicolons and decimal commas is joined to a layer', async () => {
  const features = ['01', '02', '03'].map((code, at): GeoJSON.Feature => ({ type: 'Feature', geometry: square(at), properties: { code } }));
  useAgentLayerStore.getState().addLayer({ id: 'departments', name: 'Departments', geojson: { type: 'FeatureCollection', features } });
  await drop('FILO2020_DISP_DEP.csv', [INSEE]);
  expect(await matches()).toBe('3 of 3 rows matched an area');
  expect(screen.getByTestId('area-table-format')).toHaveTextContent('Columns are separated by semicolons. Numbers have decimal commas.');
  expect(screen.queryByRole('combobox', { name: /Numbers like/ })).toBeNull();
  await choose('Values', 'GI20');
  expect(added().geojson.features.map(({ properties }) => [properties?.NBUC20, properties?.GI20])).toEqual([
    [429299.8, 0.298],
    [352012.8, 0.255],
    [233237.8, 0.248],
  ]);
});

it('a layer with the codes comes before a layer whose counts are the same numbers', async () => {
  const layerOf = (id: string, properties: Record<string, unknown>[]) =>
    useAgentLayerStore.getState().addLayer({
      id,
      name: id,
      geojson: { type: 'FeatureCollection', features: properties.map((entry, at) => ({ type: 'Feature', geometry: square(at), properties: entry })) },
    });
  layerOf('counties', [1, 2, 3, 1, 2, 1].map((moved) => ({ moved })));
  layerOf('departments', ['01', '02', '03'].map((code) => ({ code })));
  await drop('FILO2020_DISP_DEP.csv', [INSEE]);
  await matches();
  expect(await box('Kind of area')).toHaveValue('departments');
});

it('counts are not matched to the counts of a layer', async () => {
  const features = [1, 2, 3, 1, 2, 1].map((moved, at): GeoJSON.Feature => ({ type: 'Feature', geometry: square(at), properties: { moved } }));
  useAgentLayerStore.getState().addLayer({ id: 'counties', name: 'Counties', geojson: { type: 'FeatureCollection', features } });
  await drop('deaths.csv', ['canton,deaths', 'ZH,1', 'BE,2', 'UR,3']);
  expect(await screen.findByText(/no column has the codes of areas known here/)).toBeInTheDocument();
});

it('a census file with the state and the county in two columns is matched to counties', async () => {
  await drop('co-est2024-alldata.csv', [CENSUS]);
  expect(await matches()).toBe('4 of 5 rows matched an areaNot matched:01000 Alabama');
  expect(await box('Column with the areas')).toHaveValue('STATE and COUNTY');
  expect(await box('Values')).toHaveValue('ESTIMATESBASE2020');
  expect(added().geojson.features.map(({ properties }) => [properties?.CTYNAME, properties?.ESTIMATESBASE2020])).toEqual([
    ['Autauga County', 58800],
    ['Baldwin County', 231767],
    ['Oglala Lakota County', 13671],
    ['Denali Borough', 1624],
  ]);
});

it('small counts are not suggested as US states, and can still be chosen', async () => {
  await drop('COVID19_Fallzahlen_Kanton_ZG_total.csv', [ZUG]);
  expect(await screen.findByText(/no column has the codes of areas known here.*The numbers in .*current_hosp.* are also the numbers of areas/)).toBeInTheDocument();
  expect(await box('Kind of area')).toHaveValue('');
  expect(screen.getByRole('button', { name: 'Add to map' })).toBeDisabled();
  await choose('Column with the areas', 'current_hosp');
  expect(await box('Kind of area')).toHaveValue('US states, FIPS numbers');
});

it('the user says what 1,234 means when the file does not show it', async () => {
  await drop('wages.csv', ['land;lohn', 'DE;2,343', 'FR;1,802', 'EL;1,027']);
  await matches();
  expect(await box('Numbers like 2,343')).toHaveValue('Decimals: 2.343');
  await choose('Numbers like 2,343', 'Thousands: 2343');
  await matches();
  expect(added().geojson.features.map(({ properties }) => properties?.lohn).sort()).toEqual([1027, 1802, 2343]);
});

it('a file with coordinates or addresses is imported as points', async () => {
  const { onImport } = await drop('places.csv', ['fips,lat,lon', '1001,32.5,-86.6', '1003,30.7,-87.7']);
  expect(onImport.mock.calls[0][1].features).toHaveLength(2);
  expect(useAreaTableStore.getState().waiting).toEqual([]);
});
