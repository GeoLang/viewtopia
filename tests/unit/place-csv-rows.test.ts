import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/duckdb/importVector', () => ({ importVectorFiles: vi.fn() }));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

import { useAuthStore } from '../../src/features/auth/store';
import { importFiles, type ImportStatus } from '../../src/lib/importFiles';
import { parseCsv } from '../../src/lib/csv';

const CANDIDATES = [
  'Site,Address,City,Postal Code,Rent,Latitude,Longitude',
  'Yonge,2300 Yonge St,Toronto,M4P 1E4,"1,200",43.7,-79.4',
  'Overlea,45 Overlea Blvd,East York,M4H 1C33,"2,400",,',
  'Nowhere,99999 Yonge St,Toronto,M4P 1E4,900',
].join('\n');

const HITS: Record<string, object[]> = {
  '45 Overlea Blvd, East York': [{ lat: 43.705, lon: -79.35, kind: 'address', match_type: 'exact' }],
  '220 Yonge St, Toronto': [{ lat: 43.654, lon: -79.381, kind: 'address', match_type: 'exact' }],
  '99999 Yonge St, Toronto': [{ lat: 43.789, lon: -79.418, kind: 'address', match_type: 'fuzzy' }],
  'Bloor St, Toronto': [{ lat: 43.6, lon: -79.5, kind: 'street', match_type: 'exact' }],
};

const uploaded: File[] = [];
let geocoderStatus = 200;

async function fakePlatform(url: string, init: RequestInit): Promise<Response> {
  if (url === '/agent/upload') {
    uploaded.push((init.body as FormData).get('file') as File);
    return new Response('{}');
  }
  expect(url).toBe('/api/geocode/batch');
  const { queries } = JSON.parse(String(init.body)) as { queries: string[] };
  return new Response(JSON.stringify({ results: queries.map((query) => HITS[query] ?? []) }), {
    status: geocoderStatus,
  });
}

async function importCsv(text: string) {
  const statuses: ImportStatus[] = [];
  const onImport = vi.fn();
  await importFiles([new File([text], 'sites.csv')], onImport, (status) => statuses.push(status));
  return { status: statuses[0], geojson: onImport.mock.calls[0]?.[1] as GeoJSON.FeatureCollection };
}

describe('CSV rows with an address and no coordinates', () => {
  beforeEach(() => {
    uploaded.length = 0;
    geocoderStatus = 200;
    vi.stubGlobal('fetch', vi.fn(fakePlatform));
    useAuthStore.setState({ token: 'jwt', loggedIn: true });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('places the exact match and reports the address it could not find', async () => {
    const { status, geojson } = await importCsv(CANDIDATES);

    expect(geojson.features.map((feature) => feature.properties?.Site)).toEqual(['Yonge', 'Overlea']);
    expect(geojson.features[1].geometry).toEqual({ type: 'Point', coordinates: [-79.35, 43.705] });
    expect(status.failed).toBe(false);
    expect(status.text).toContain('placed by address: 45 Overlea Blvd');
    expect(status.text).toContain('address not found: 99999 Yonge St');
  });

  it('sends the chat the file with the coordinates filled in', async () => {
    await importCsv(CANDIDATES);

    const { columns, rows } = parseCsv(await uploaded[0].text());
    expect(uploaded[0].name).toBe('sites.csv');
    expect(columns).toEqual(['Site', 'Address', 'City', 'Postal Code', 'Rent', 'Latitude', 'Longitude']);
    expect(rows[1]).toEqual(['Overlea', '45 Overlea Blvd', 'East York', 'M4H 1C33', '2,400', '43.705', '-79.35']);
    expect(rows[2].slice(-2)).toEqual(['', '']);
  });

  it('reads a file that has addresses and no coordinate columns', async () => {
    const { geojson } = await importCsv('Address,City\n45 Overlea Blvd,East York\nBloor St,Toronto\n');

    expect(geojson.features).toHaveLength(1);
    expect(geojson.features[0].properties).toEqual({ Address: '45 Overlea Blvd', City: 'East York' });
  });

  it('looks up an address behind a suite number and keeps the city it is in', async () => {
    const { status, geojson } = await importCsv(
      'Address,City\n"Suite 200, 220 Yonge St",Toronto\n"Unit 5, 220 Yonge St, Toronto",\n',
    );

    expect(geojson.features.map((feature) => feature.geometry)).toEqual([
      { type: 'Point', coordinates: [-79.381, 43.654] },
      { type: 'Point', coordinates: [-79.381, 43.654] },
    ]);
    expect(geojson.features[0].properties?.Address).toBe('Suite 200, 220 Yonge St');
    expect(status.text).toContain('placed by address: Suite 200, 220 Yonge St');
  });

  it('refuses a file when none of its addresses is found', async () => {
    const { status } = await importCsv('Address,City\nBloor St,Toronto\n');

    expect(status).toEqual({ text: 'sites.csv: none of the addresses was found', failed: true });
    expect(uploaded).toEqual([]);
  });

  it('keeps the rows that have coordinates when the lookup is down', async () => {
    geocoderStatus = 502;
    const { status, geojson } = await importCsv(CANDIDATES);

    expect(geojson.features).toHaveLength(1);
    expect(status.text).toContain('addresses not looked up: address lookup answered HTTP 502');
  });

  it('looks nothing up when every row has coordinates', async () => {
    await importCsv('Address,lat,lon\n2300 Yonge St,43.7,-79.4\n');

    expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual(['/agent/upload']);
  });
});
