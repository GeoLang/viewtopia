import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';

// only the duckdb side is mocked, the CSV path stays the real one
vi.mock('../../src/duckdb/importVector', () => ({ importVectorFiles: vi.fn() }));
vi.mock('@mantine/notifications', () => ({ notifications: { show: vi.fn() } }));

import { SpaceTimePanel } from '../../src/features/spacetime/SpaceTimePanel';
import { useSpaceTimeStore } from '../../src/features/spacetime/store';
import { parseCsv } from '../../src/lib/csv';
import { importFiles, type ImportStatus } from '../../src/lib/importFiles';
import { parseImport } from '../../src/lib/importGeoJson';
import { parseTrack } from '../../src/lib/trackParsers';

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

const SITES = [
  'name,address,longitude,latitude',
  'Shop,"1 Main St, Unit 5",-79.38,43.65',
  'Depot,2 Main St,,',
  'Kiosk,3 Main St, Unit 9,-79.4,43.7',
  '"The ""Old"" Mill",4 Main St,-79.5,43.8',
].join('\r\n');

describe('parseCsv', () => {
  it('keeps commas, line breaks and doubled quotes inside quoted values', () => {
    const { columns, rows } = parseCsv('a,b\n"1, 2","line one\nline ""two"""\n');
    expect(columns).toEqual(['a', 'b']);
    expect(rows).toEqual([['1, 2', 'line one\nline "two"']]);
  });

  it('refuses a quote that is never closed', () => {
    expect(() => parseCsv('a,b\n"1,2\n3,4')).toThrow(/closing quote/);
  });

  it('drops only rows with values past the last column', () => {
    const { rows, misalignedRowCount } = parseCsv('a,b\n1,2,,\n1,2,3\n');
    expect(rows).toEqual([['1', '2', '', '']]);
    expect(misalignedRowCount).toBe(1);
  });
});

describe('CSV imports', () => {
  it('places a site whose address has a comma and leaves out the one with no coordinates', () => {
    const { features, skippedRowCount } = parseImport('sites.csv', SITES);

    expect(features.map((f) => f.geometry)).toEqual([
      { type: 'Point', coordinates: [-79.38, 43.65] },
      { type: 'Point', coordinates: [-79.5, 43.8] },
    ]);
    expect(features.map((f) => f.properties)).toEqual([
      { name: 'Shop', address: '1 Main St, Unit 5' },
      { name: 'The "Old" Mill', address: '4 Main St' },
    ]);
    expect(skippedRowCount).toBe(2);
  });

  it('says why a file with no usable row is refused', () => {
    expect(() => parseImport('sites.csv', 'name,lon,lat\nDepot,,')).toThrow(
      /valid longitude and latitude/,
    );
  });

  it('shows the skipped rows and hands on plain GeoJSON', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"results":[[]]}')));
    const statuses: ImportStatus[] = [];
    const onImport = vi.fn();
    await importFiles([new File([SITES], 'sites.csv')], onImport, (status) => statuses.push(status));

    expect(statuses).toEqual([
      { text: 'sites.csv: 2 features, 2 rows skipped, address not found: 2 Main St', failed: false },
    ]);
    expect(Object.keys(onImport.mock.calls[0][1]).sort()).toEqual(['features', 'type']);
    vi.unstubAllGlobals();
  });

  it('reads a track the same way', () => {
    const track = parseTrack(
      'walk.csv',
      'name,lat,lon,ele\n"Gate, north",51.5,-0.1,10\nlost,,,\nhill,51.51,-0.12,',
    );

    expect(track.points).toEqual([
      [-0.1, 51.5, 10],
      [-0.12, 51.51, undefined],
    ]);
    expect(track.skippedRowCount).toBe(1);
  });
});

describe('space-time CSV import', () => {
  beforeEach(() => {
    useSpaceTimeStore.setState({
      panelOpen: true,
      entities: new Map(),
      tracks: [],
      importStatus: null,
    });
  });
  afterEach(cleanup);

  it('reads quoted names and counts rows with no position', async () => {
    const { container } = render(
      <MantineProvider>
        <SpaceTimePanel />
      </MantineProvider>,
    );
    const csv = [
      'name,lat,lng,timestamp',
      '"Doe, Jane",43.65,-79.38,2024-01-15T08:00:00Z',
      '"Doe, Jane",,,2024-01-15T08:05:00Z',
    ].join('\n');
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File([csv], 'people.csv')] } });

    expect(await screen.findByTestId('spacetime-import-status')).toHaveTextContent(
      'Imported 1 entities, 1 positions, 1 row skipped',
    );
    const { entities, tracks } = useSpaceTimeStore.getState();
    expect([...entities.values()].map((entity) => entity.name)).toEqual(['Doe, Jane']);
    expect(tracks[0].events.map(({ lng, lat }) => [lng, lat])).toEqual([[-79.38, 43.65]]);
  });

  it('leaves out a position whose time is blank or unreadable', async () => {
    const { container } = render(
      <MantineProvider>
        <SpaceTimePanel />
      </MantineProvider>,
    );
    const csv = [
      'name,lat,lng,timestamp',
      'Jane,43.65,-79.38,2024-01-15T08:00:00Z',
      'Jane,43.66,-79.39,',
      'Jane,43.67,-79.40,12:30',
    ].join('\n');
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File([csv], 'people.csv')] } });

    expect(await screen.findByTestId('spacetime-import-status')).toHaveTextContent(
      'Imported 1 entities, 1 positions, 2 rows skipped',
    );
    const [track] = useSpaceTimeStore.getState().tracks;
    expect(track.events.map(({ timestamp }) => timestamp)).toEqual([1705305600000]);
  });
});
