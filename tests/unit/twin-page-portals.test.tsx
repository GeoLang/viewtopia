import { readFileSync } from 'node:fs';
import { MantineProvider } from '@mantine/core';
import { notifications, notificationsStore } from '@mantine/notifications';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AddEntries } from '../../src/features/twinPage/AddEntries';
import { addEntryToMap } from '../../src/features/twinPage/addEntry';
import { Catalogue } from '../../src/features/twinPage/Catalogue';
import { EMPTY_TWIN_PAGE, parseTwinPage, type CatalogueEntry, type PortalSource } from '../../src/features/twinPage/content';
import { useAgentLayerStore } from '../../src/store/agentLayers';
import { useOgcLayerStore } from '../../src/store/ogcLayers';

window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
Element.prototype.scrollIntoView = vi.fn();
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const WMS_CAPABILITIES = readFileSync('tests/unit/fixtures/capabilities/wms.xml', 'utf8');
const CSW_RECORDS = readFileSync('tests/unit/fixtures/csw/iso-switzerland.xml', 'utf8');
const CSW_CAPABILITIES = `
  <csw:Capabilities xmlns:csw="http://www.opengis.net/cat/csw/2.0.2" xmlns:ows="http://www.opengis.net/ows" version="2.0.2">
    <ows:OperationsMetadata><ows:Operation name="GetRecords"><ows:Parameter name="outputSchema"><ows:Value>http://www.isotc211.org/2005/gmd</ows:Value></ows:Parameter></ows:Operation></ows:OperationsMetadata>
  </csw:Capabilities>`;
const TREE = { type: 'Feature', geometry: { type: 'Point', coordinates: [1, 2] }, properties: { kind: 'oak' } };
const ARCGIS_ROOT = 'https://gis.town.example/arcgis/rest/services';
const FEATURE_ANSWERS: Record<string, unknown> = {
  '': { folders: ['parks'], services: [] },
  '/parks': { folders: [], services: Array.from({ length: 45 }, (_, index) => ({ name: `parks/Survey ${index}`, type: 'FeatureServer' })) },
  '/parks/Survey 0/FeatureServer': { layers: [{ id: 0, name: 'Trees' }, { id: 1, name: 'Photos', type: 'Raster Layer' }] },
  '/parks/Survey 0/FeatureServer/0': { copyrightText: 'Town' },
};

const requests: URL[] = [];

const ckanDataset = (number: number) => ({
  name: `trees-${number}`,
  title: `Trees ${number}`,
  organization: { title: 'Parks office' },
  resources: [{ format: 'GeoJSON', url: `https://files.example/${number}.geojson`, name: 'Trees' }],
});

function answer(url: URL): Response {
  const { host, pathname, searchParams } = url;
  if (host === 'gone.example') throw new TypeError('Failed to fetch');
  if (host === 'ckan.example') {
    const start = Number(searchParams.get('start'));
    const datasets = Array.from({ length: 25 }, (_, index) => ckanDataset(index));
    return Response.json({ result: { count: datasets.length, results: datasets.slice(start, start + 20) } });
  }
  if (host === 'files.example') return Response.json({ type: 'FeatureCollection', features: [TREE] });
  if (host === 'csw.example') {
    if (searchParams.get('request') === 'GetCapabilities') return new Response(CSW_CAPABILITIES);
    const isLanguageTrial = !searchParams.get('constraint')?.includes('Wald');
    return new Response(isLanguageTrial ? '<GetRecordsResponse><SearchResults numberOfRecordsMatched="0"/></GetRecordsResponse>' : CSW_RECORDS);
  }
  if (host === 'geodienste.ch' || host === 'wms.example') return new Response(WMS_CAPABILITIES);
  if (host === 'api.us.socrata.com') {
    return Response.json({ resultSetSize: 1, results: [{ resource: { id: 'aaaa-1111', name: 'Benches', type: 'dataset', columns_datatype: ['Point'] }, metadata: { domain: 'data.town.example' } }] });
  }
  if (host === 'town.maps.example') {
    if (pathname === '/sharing/rest/portals/self') return Response.json({ id: 'TOWN1', name: 'Town of Example' });
    if (pathname === '/sharing/rest/search') {
      return Response.json({ total: 21, nextStart: 21, results: [{ id: 'item1', title: 'Town trees', owner: 'gis', type: 'Feature Service' }] });
    }
    return Response.json({ type: 'Feature Service', title: 'Town trees', url: `${ARCGIS_ROOT}/parks/Survey 0/FeatureServer` });
  }
  if (searchParams.has('returnCountOnly')) return Response.json({ count: 1 });
  if (pathname.endsWith('/query')) return Response.json({ type: 'FeatureCollection', features: [TREE] });
  const path = decodeURIComponent(url.href.split('?')[0]).slice(ARCGIS_ROOT.length);
  return Response.json(FEATURE_ANSWERS[path] ?? { error: { message: `nothing at ${path}` } });
}

function portalEntry(type: PortalSource['type'], url: string, changes: Partial<PortalSource> = {}): CatalogueEntry {
  const source: PortalSource = { kind: 'portal', type, url, query: '', ...changes };
  return { id: '11111111-1111-4111-8111-111111111111', name: 'Town data', description: 'All **data**', credit: '', licence: '', source };
}

function showToVisitor(entry: CatalogueEntry) {
  render(
    <MantineProvider>
      <Catalogue content={{ ...EMPTY_TWIN_PAGE, catalogue: [entry] }} emptyText="" />
    </MantineProvider>,
  );
  return screen.getByRole('button', { name: 'Town data' });
}
const shownRows = () => screen.queryAllByTestId('open-dataset');
const click = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));

beforeEach(() => {
  requests.length = 0;
  notifications.clean();
  useAgentLayerStore.setState({ layers: [] });
  useOgcLayerStore.setState({ layers: [] });
  vi.stubGlobal('fetch', vi.fn(async (address: string) => {
    const url = new URL(address, window.location.origin);
    requests.push(url);
    return answer(url);
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('a portal in the catalogue', () => {
  it('is read after the click, 20 rows at a time, and a row is drawn with its credit', async () => {
    window.history.replaceState(null, '', '/twin/town');
    const folder = showToVisitor(portalEntry('ckan', 'https://ckan.example/dataset/', { query: 'trees' }));
    expect(requests).toEqual([]);
    fireEvent.click(folder);
    await waitFor(() => expect(shownRows()).toHaveLength(20));
    expect(requests.map(({ pathname, searchParams }) => [pathname, searchParams.get('q')])).toEqual([['/api/3/action/package_search', 'trees']]);
    await click('Show more');
    await waitFor(() => expect(shownRows()).toHaveLength(25));
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();

    await click('Add Trees 24');
    expect(await screen.findByTestId('entry-outcome')).toHaveTextContent('1 features');
    expect(useAgentLayerStore.getState().layers).toMatchObject([{ name: 'Trees 24', attribution: 'Parks office' }]);
    const messages = notificationsStore.getState().notifications.map(({ title }) => title);
    expect(messages).toEqual(['Imported']);
  });

  it('that is gone is not available at the moment', async () => {
    fireEvent.click(showToVisitor(portalEntry('ckan', 'https://gone.example')));
    expect(await screen.findByTestId('portal-problem')).toHaveTextContent('This list is not available at the moment.');
  });

  it('of one Socrata domain lists the datasets of that domain only', async () => {
    fireEvent.click(showToVisitor(portalEntry('socrata', 'https://data.town.example/browse')));
    await waitFor(() => expect(shownRows()).toHaveLength(1));
    expect(requests[0].searchParams.get('domains')).toBe('data.town.example');
  });

  it('of an ArcGIS organisation lists its items only, and says which layers of an item are drawn', async () => {
    fireEvent.click(showToVisitor(portalEntry('arcgis', 'https://town.maps.example/home/', { query: 'trees' })));
    await click('Add Town trees');
    const search = requests.find(({ pathname }) => pathname.endsWith('/search'));
    expect(search?.searchParams.get('q')).toContain('((trees) AND orgid:TOWN1) AND ');
    expect(await screen.findByTestId('entry-outcome')).toHaveTextContent(/^1 of 2 layers are on the map\. Photos: /);
  });

  it('that is an ArcGIS server opens folder by folder', async () => {
    fireEvent.click(showToVisitor(portalEntry('map_service', ARCGIS_ROOT)));
    await click('Open parks');
    await screen.findByRole('button', { name: 'Open Survey 0' });
    expect(shownRows()).toHaveLength(1 + 20);
    await click('Open Survey 0');
    expect(screen.queryByText('Photos')).toBeNull();
    await click('Add Trees');
    expect(await screen.findByTestId('entry-outcome')).toHaveTextContent('Trees: 1 features');
    await click('Close parks');
    expect(shownRows()).toHaveLength(1);
  });

  it('that is a catalogue server opens the layers of a service, which get the credit of the dataset', async () => {
    fireEvent.click(showToVisitor(portalEntry('csw', 'https://csw.example/csw', { query: 'Waldreservate' })));
    await click('Add Waldreservate (ZG)');
    expect(await screen.findByText('Choose the layer of the dataset in the list.')).toBeInTheDocument();
    fireEvent.click((await screen.findAllByRole('button', { name: /^Add Topographic WMS/ }))[0]);
    await waitFor(() => expect(useOgcLayerStore.getState().layers).toMatchObject([{ attribution: expect.stringContaining('Amt für Wald und Wild') }]));
  });

  it('that is a filtered service lists the layers that match, and gives them its credit', async () => {
    const entry = portalEntry('map_service', 'https://wms.example/ows?service=WMS', { query: 'topo-wms' });
    fireEvent.click(showToVisitor({ ...entry, credit: 'City maps' }));
    await waitFor(() => expect(shownRows().length).toBeGreaterThan(0));
    for (const row of shownRows()) expect(row).toHaveTextContent('Topographic WMS');
    fireEvent.click(within(shownRows()[0]).getByRole('button'));
    await waitFor(() => expect(useOgcLayerStore.getState().layers).toMatchObject([{ type: 'wms', attribution: 'City maps' }]));
  });

  it('is not added to the map as one layer', async () => {
    await expect(addEntryToMap(portalEntry('ckan', 'https://ckan.example'))).rejects.toThrow('one by one');
  });
});

describe('an editor', () => {
  let saved: CatalogueEntry[] = [];
  async function openForm(choice: string) {
    saved = [];
    render(
      <MantineProvider>
        <AddEntries
          projectId="p-1"
          onAdd={async (entry) => {
            saved.push(entry);
            return { state: 'saved', content: EMPTY_TWIN_PAGE };
          }}
        />
      </MantineProvider>,
    );
    fireEvent.click(screen.getByRole('combobox', { name: 'Add from' }));
    fireEvent.click(await screen.findByText(choice));
  }
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const contentOf = (catalogue: CatalogueEntry[]) => parseTwinPage({ ...EMPTY_TWIN_PAGE, catalogue }).catalogue;

  it('adds a portal as one entry after it answered', async () => {
    await openForm('Open data portal or catalogue server');
    type('Address of the portal', 'gone.example');
    await click('Add the portal as a folder');
    expect(await screen.findByText(/does not let other websites read it/)).toBeInTheDocument();
    type('Address of the portal', 'https://ckan.example?apikey=abc');
    requests.length = 0;
    await click('Add the portal as a folder');
    expect(await screen.findByText('The address has an access key in it.')).toBeInTheDocument();
    expect(requests).toEqual([]);
    expect(saved).toEqual([]);

    type('Address of the portal', 'ckan.example');
    type('Search words', ' trees ');
    await click('Add the portal as a folder');
    expect(await screen.findByText('ckan.example is in the catalogue')).toBeInTheDocument();
    expect(contentOf(saved)).toMatchObject([{ name: 'ckan.example', source: { kind: 'portal', type: 'ckan', url: 'https://ckan.example', query: 'trees' } }]);
  });

  it('adds the filtered list of a service as one entry', async () => {
    await openForm('Address of a map service');
    fireEvent.change(screen.getByPlaceholderText('Service URL'), { target: { value: 'https://wms.example/ows' } });
    await click('Show layers');
    fireEvent.change(await screen.findByLabelText('Filter the list'), { target: { value: 'topo' } });
    await click('Add this list as a folder');
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(contentOf(saved)).toMatchObject([{ source: { kind: 'portal', type: 'map_service', url: 'https://wms.example/ows', query: 'topo' } }]);
  });
});
