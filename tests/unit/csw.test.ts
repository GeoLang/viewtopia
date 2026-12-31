import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openCswServer, searchCsw, type CswServer } from '../../src/features/openData/csw';
import { useOgcLayerStore } from '../../src/store/ogcLayers';

const record = (name: string) => readFileSync(`tests/unit/fixtures/csw/${name}.xml`, 'utf8');
const wmsCapabilities = readFileSync('tests/unit/fixtures/capabilities/wms.xml', 'utf8');
const requests: URL[] = [];

function serve(answer: (url: URL) => string) {
  vi.stubGlobal('fetch', async (address: string) => {
    const url = new URL(address);
    requests.push(url);
    return new Response(answer(url));
  });
}

const SERVER: CswServer = {
  name: 'Town',
  address: 'https://town.example/geonetwork/srv/eng/csw',
  constraintLanguage: 'CQL_TEXT',
  hasIsoRecords: true,
  searchesMapView: true,
};
const VIEW = { west: 5, south: 46, east: 10, north: 48, centerLng: 7.5, centerLat: 47 };
const constraint = () => requests.at(-1)?.searchParams.get('constraint') ?? '';
const firstDataset = async (server: CswServer) => (await searchCsw(server, 'water', 0, null)).datasets[0];

const dublinCore = (links: string, rights = 'otherRestrictions') => `
  <csw:GetRecordsResponse xmlns:csw="http://www.opengis.net/cat/csw/2.0.2" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dct="http://purl.org/dc/terms/">
    <csw:SearchResults numberOfRecordsMatched="21"><csw:Record>
      <dc:identifier>roads 1</dc:identifier><dc:title>Roads</dc:title><dc:creator>Road office</dc:creator>
      <dc:rights>${rights}</dc:rights>${links}
    </csw:Record></csw:SearchResults>
  </csw:GetRecordsResponse>`;

beforeEach(() => {
  requests.length = 0;
  useOgcLayerStore.setState({ layers: [] });
});
afterEach(() => vi.unstubAllGlobals());

describe('a search of a catalogue server', () => {
  it('reads the publisher, the use limits, the page and the links the map can draw from ISO 19139', async () => {
    serve(() => record('iso-scotland'));
    const { datasets, hasMore } = await searchCsw(SERVER, 'standing water', 0, null);
    expect(hasMore).toBe(true);
    expect(datasets).toMatchObject([
      {
        title: 'Standing Waters Sample Points',
        publisher: 'NatureScot',
        licence: 'The Standing Waters Sample Points dataset is a Free to Use dataset. no limitations',
        pageUrl: 'https://town.example/geonetwork/srv/eng/catalog.search#/metadata/85c6fac8-5a6b-4d71-b089-5669b9caccee',
      },
    ]);
    expect(datasets[0].files.map(({ label }) => label)).toEqual([
      'WMS: swsp',
      'WFS: habitatsandspecies:swsp',
      'Shapefile: ESRI Shapefile (EPSG:27700)',
      'GeoPackage: Geopackage (EPSG:27700)',
    ]);
  });

  it('reads a record of the Swiss profile in several languages', async () => {
    serve(() => record('iso-switzerland'));
    const dataset = await firstDataset(SERVER);
    expect(dataset).toMatchObject({ title: 'Waldreservate (ZG)', publisher: 'Amt für Wald und Wild' });
    expect(dataset.files[0].label).toBe('WMS: Waldreservate (WMS)');
  });

  it('asks for every word, a drawable link and the map view, and the later page', async () => {
    serve(() => record('iso-scotland'));
    await searchCsw(SERVER, "l'eau 100%", 2, VIEW);
    expect(constraint()).toMatch(/^csw:AnyText LIKE '\*l''eau\*' AND csw:AnyText LIKE '\*100\*' AND \(csw:AnyText LIKE '\*wms\*' OR /);
    expect(constraint()).toMatch(/ AND BBOX\(ows:BoundingBox,5,46,10,48\)$/);
    expect(requests[0].searchParams.get('startPosition')).toBe('41');
  });

  it('writes the same search as an XML filter for a server without CQL', async () => {
    serve(() => record('iso-scotland'));
    await searchCsw({ ...SERVER, constraintLanguage: 'FILTER' }, 'a&b', 0, VIEW);
    const filter = new DOMParser().parseFromString(constraint(), 'text/xml');
    expect(filter.querySelector('Literal')?.textContent).toBe('*a&b*');
    expect(filter.getElementsByTagName('gml:lowerCorner')[0].textContent).toBe('5 46');
  });

  it('reads dct:references of a server with Dublin Core only', async () => {
    serve(() => dublinCore('<dct:references scheme="OGC:WFS">http://maps.example/ows?typeNames=roads</dct:references><dct:references>https://maps.example/about.html</dct:references>'));
    const dataset = await firstDataset({ ...SERVER, address: 'https://town.example/csw', hasIsoRecords: false });
    expect(dataset).toMatchObject({ publisher: 'Road office', licence: null });
    expect(dataset.files.map(({ label }) => label)).toEqual(['WFS: roads']);
    expect(new URL(dataset.pageUrl).searchParams.get('id')).toBe('roads 1');
  });

  it('shows the reason of a server that refuses', async () => {
    serve(() => '<ExceptionReport><Exception><ExceptionText>Invalid query</ExceptionText></Exception></ExceptionReport>');
    await expect(searchCsw(SERVER, 'water', 0, null)).rejects.toThrow('Invalid query');
  });
});

describe('adding a service of a record', () => {
  const linkToWms = (layerName: string) => (url: URL) =>
    url.searchParams.get('request') === 'GetRecords'
      ? dublinCore(`<dc:URI protocol="OGC:WMS" name="${layerName}">https://ows.terrestris.de/osm/service</dc:URI>`, 'Free to use')
      : wmsCapabilities;
  const server = { ...SERVER, address: 'https://town.example/csw', hasIsoRecords: false };

  it('adds the named layer with the publisher, the use limits and the link to the record', async () => {
    serve(linkToWms('OSM-WMS'));
    const dataset = await firstDataset(server);
    expect(await dataset.files[0].addToMap()).toMatchObject({ failed: false });
    const [layer] = useOgcLayerStore.getState().layers;
    expect(new URL(layer.url).searchParams.get('layers')).toBe('OSM-WMS');
    expect(layer.attribution).toBe(`Road office\nFree to use\n${dataset.pageUrl}`);
  });

  it('gives the address of the service when the record names no layer of it', async () => {
    serve(linkToWms('Web Map Service'));
    const added = await (await firstDataset(server)).files[0].addToMap();
    expect(added).toMatchObject({ serviceToOpen: { address: 'https://ows.terrestris.de/osm/service?service=WMS' } });
    expect(useOgcLayerStore.getState().layers).toEqual([]);
  });
});

it('does not load a linked file that is too large for a browser', async () => {
  serve(() => dublinCore('<dct:references>https://files.example/roads.geojson</dct:references>'));
  const [file] = (await firstDataset({ ...SERVER, hasIsoRecords: false })).files;
  const methods: (string | undefined)[] = [];
  vi.stubGlobal('fetch', async (_address: string, options?: RequestInit) => {
    methods.push(options?.method);
    return new Response(null, { headers: { 'content-length': '1247739476' } });
  });
  await expect(file.addToMap()).rejects.toThrow('1.2 GB');
  expect(methods).toEqual(['HEAD']);
});

describe('a pasted address', () => {
  const capabilities = `
    <csw:Capabilities xmlns:csw="http://www.opengis.net/cat/csw/2.0.2" xmlns:ows="http://www.opengis.net/ows" xmlns:ogc="http://www.opengis.net/ogc" version="2.0.2">
      <ows:ServiceIdentification><ows:Title>Town catalogue</ows:Title></ows:ServiceIdentification>
      <ows:OperationsMetadata><ows:Operation name="GetRecords"><ows:Parameter name="outputSchema"><ows:Value>http://www.isotc211.org/2005/gmd</ows:Value></ows:Parameter></ows:Operation></ows:OperationsMetadata>
      <ogc:Filter_Capabilities><ogc:SpatialOperators><ogc:SpatialOperator name="BBOX"/></ogc:SpatialOperators></ogc:Filter_Capabilities>
    </csw:Capabilities>`;
  const matched = (count: number) => `<GetRecordsResponse><SearchResults numberOfRecordsMatched="${count}"/></GetRecordsResponse>`;
  const isSearch = (url: URL) => url.searchParams.get('request') === 'GetRecords';

  it('is described by the server, with the language of searches it answers', async () => {
    serve((url) => {
      if (!isSearch(url)) return capabilities;
      return url.searchParams.get('constraintLanguage') === 'FILTER' ? matched(0) : '<ExceptionReport/>';
    });
    expect(await openCswServer('town.example/csw?map=a&SERVICE=CSW&request=GetCapabilities')).toEqual({
      name: 'Town catalogue',
      address: 'https://town.example/csw?map=a',
      constraintLanguage: 'FILTER',
      hasIsoRecords: true,
      searchesMapView: true,
    });
  });

  it('of a server that ignores the words of a search is refused', async () => {
    serve((url) => (isSearch(url) ? matched(24_089) : capabilities));
    await expect(openCswServer('https://town.example/csw')).rejects.toThrow('ignores the words');
  });

  it('without a catalogue server is refused', async () => {
    serve(() => '<html/>');
    await expect(openCswServer('https://town.example')).rejects.toThrow('No catalogue server');
  });
});
