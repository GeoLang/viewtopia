import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { searchCkan } from '../../src/features/openData/ckan';
import { searchOpenData } from '../../src/features/openData/portals';
import { searchSocrata } from '../../src/features/openData/socrata';
import { useAgentLayerStore } from '../../src/store/agentLayers';

const POINT = { type: 'Feature', geometry: { type: 'Point', coordinates: [-97.7, 30.2] }, properties: { kind: 'oak' } };
const requests: URL[] = [];

function serve(answers: (url: URL) => unknown) {
  vi.stubGlobal('fetch', async (address: string) => {
    const url = new URL(address);
    requests.push(url);
    return new Response(JSON.stringify(answers(url)));
  });
}

const resource = (fields: object) => ({ type: 'dataset', name: 'Trees', description: '', columns_datatype: [], parent_fxf: [], ...fields });
const socrataAnswer = {
  resultSetSize: 90,
  results: [
    { resource: resource({ id: 'aaaa-1111', columns_datatype: ['Text', 'Point'], description: '<p>Street <b>trees</b></p>' }), metadata: { domain: 'data.town.example' } },
    { resource: resource({ id: 'bbbb-2222', type: 'map', parent_fxf: ['cccc-3333'] }), metadata: { domain: 'data.town.example' } },
    { resource: resource({ id: 'dddd-4444', columns_datatype: ['Text'] }), metadata: { domain: 'data.town.example' } },
  ],
};

function serveSocrataTrees({ total, inView }: { total: number; inView: number }) {
  serve((url) => {
    if (url.pathname === '/api/catalog/v1') return socrataAnswer;
    if (url.pathname.startsWith('/api/views/')) {
      return { name: 'Town trees', attribution: 'Parks office', columns: [{ fieldName: 'kind', dataTypeName: 'text' }, { fieldName: 'spot', dataTypeName: 'point' }] };
    }
    if (url.pathname.endsWith('.geojson')) return { type: 'FeatureCollection', features: [POINT] };
    return [{ total: String(url.searchParams.get('$where')?.includes('intersects') ? inView : total) }];
  });
}

const addFirstTrees = async () => (await searchSocrata('trees', 0)).datasets[0].files[0].addToMap();
const rowsRequest = () => requests.find(({ pathname }) => pathname.endsWith('.geojson'));

beforeEach(() => {
  requests.length = 0;
  useAgentLayerStore.setState({ layers: [] });
});
afterEach(() => vi.unstubAllGlobals());

describe('a search of the socrata portals', () => {
  it('lists datasets with places, and the dataset behind a map', async () => {
    serve(() => socrataAnswer);
    const { datasets, hasMore } = await searchSocrata('trees', 0);
    expect(datasets.map(({ id }) => id)).toEqual(['data.town.example/aaaa-1111', 'data.town.example/cccc-3333']);
    expect(datasets[0].summary).toBe('Street trees');
    expect(hasMore).toBe(true);
    expect((await searchSocrata('trees', 4)).hasMore).toBe(false);
  });

  it('adds every row of a small dataset with its credit', async () => {
    serveSocrataTrees({ total: 1, inView: 0 });
    expect((await addFirstTrees()).failed).toBe(false);
    expect(rowsRequest()?.searchParams.get('$where')).toBe('spot IS NOT NULL');
    expect(useAgentLayerStore.getState().layers).toMatchObject([{ name: 'Town trees', attribution: 'Parks office' }]);
  });

  it('adds the rows inside the map view of a large dataset, and says so', async () => {
    serveSocrataTrees({ total: 495_739, inView: 1 });
    expect((await addFirstTrees()).text).toContain('Only the rows inside the map view');
    expect(rowsRequest()?.searchParams.get('$where')).toContain("intersects(spot, 'POLYGON((");
  });

  it('asks for a closer view when the view has too many rows', async () => {
    serveSocrataTrees({ total: 495_739, inView: 60_000 });
    await expect(addFirstTrees()).rejects.toThrow('zoom in and add it again');
    expect(rowsRequest()).toBeUndefined();
  });
});

describe('a search of a ckan portal', () => {
  it('does not load a file that is too large for a browser', async () => {
    const roads = { format: 'GeoJSON', url: 'https://files.example/roads.geojson', name: 'Roads', size: 1_247_739_476 };
    serve(() => ({ result: { count: 1, results: [{ name: 'roads', title: 'Roads', resources: [roads] }] } }));
    const [{ files }] = (await searchCkan({ name: 'Town', address: 'https://ckan.example' }, 'roads', 0)).datasets;
    expect(files[0].label).toBe('GeoJSON: Roads, 1.2 GB');
    await expect(files[0].addToMap()).rejects.toThrow('1.2 GB');
    expect(requests.some(({ host }) => host === 'files.example')).toBe(false);
  });

  it('lists datasets with files the viewer opens, the best format first', async () => {
    const file = (format: string, url: string) => ({ format, url, name: 'Parks' });
    serve(() => ({
      result: {
        count: 2,
        results: [
          {
            name: 'parks',
            title: { de: 'Parks (de)', en: 'Parks' },
            organization: { title: 'Town' },
            resources: [
              file('KML', 'http://files.example/parks.kml'),
              file('SHP', 'https://files.example/parks.prj'),
              file('ESRI REST', 'https://files.example/rest/services/Parks/FeatureServer'),
              file('http://publications.europa.eu/resource/authority/file-type/GEOJSON', 'https://files.example/parks.geojson'),
            ],
          },
          { name: 'report', title: 'Report', resources: [file('PDF', 'https://files.example/report.pdf')] },
        ],
      },
    }));
    const { datasets, hasMore } = await searchCkan({ name: 'Town', address: 'https://ckan.example' }, 'parks', 0);
    expect(datasets.map(({ title, files }) => [title, files.map(({ label }) => label)])).toEqual([['Parks', ['GeoJSON: Parks', 'KML: Parks']]]);
    expect(hasMore).toBe(false);
  });
});

it('a portal without an answer is named, and the others are listed', async () => {
  serve(() => socrataAnswer);
  const down = { name: 'Quebec', search: () => Promise.reject(new Error('down')) };
  const { datasets, failures } = await searchOpenData([down, { name: 'Cities', search: searchSocrata }], 'trees', 0);
  expect(failures).toEqual(['Quebec']);
  expect(datasets).toHaveLength(2);
});
