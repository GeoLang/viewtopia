import { readFileSync } from 'node:fs';
import { allowConsoleError, test, expect } from './console-guard';
import { serveEmptyServices } from './terrain-heights';

const WMS_CAPABILITIES = readFileSync(new URL('../unit/fixtures/capabilities/wms.xml', import.meta.url), 'utf8');
const TILE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8Dwn4EIwDiqEAAxcQP9hiXvUAAAAABJRU5ErkJggg==', 'base64');
const TREES = { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [10, 50] }, properties: { kind: 'oak' } }] };
const portal = (digit, name, type, url, query = '') => ({
  id: `${digit}0000000-0000-4000-8000-000000000000`, name, description: '', credit: '', licence: '', source: { kind: 'portal', type, url, query },
});
const PAGE = {
  organisation: 'City of Harbour', title: 'Harbour twin', introduction: '',
  start: { renderer: 'maplibre', basemap: 'dark', camera: { lng: 10, lat: 50, height: 20000, heading: 0, pitch: -90, roll: 0 }, entries: [] },
  catalogue: [
    portal('a', 'City data', 'ckan', 'https://data.harbour.example', 'trees'),
    portal('b', 'Background maps', 'map_service', 'https://maps.harbour.example/ows?service=WMS'),
    portal('c', 'Closed portal', 'ckan', 'https://gone.harbour.example'),
  ],
};
const dataset = (_, index) => ({
  name: `trees-${index}`, title: `Trees ${index}`, organization: { title: 'Parks office' },
  resources: [{ format: 'GeoJSON', url: `https://files.harbour.example/${index}.geojson`, name: 'Trees' }],
});
const DATASETS = Array.from({ length: 23 }, dataset);

test('a visitor opens portals like folders and adds their rows', async ({ page }) => {
  allowConsoleError(page, /Failed to load resource.*gone\.harbour\.example|net::ERR_FAILED/);
  const outside = [];
  const tiles = [];
  page.on('request', (request) => {
    if (request.url().includes('harbour.example')) outside.push(request);
  });
  await serveEmptyServices(page);
  await page.route('**/api/v1/twin-pages/harbour', (route) => route.fulfill({ json: PAGE }));
  await page.route('https://data.harbour.example/**', (route) => {
    const start = Number(new URL(route.request().url()).searchParams.get('start'));
    return route.fulfill({ json: { result: { count: DATASETS.length, results: DATASETS.slice(start, start + 20) } } });
  });
  await page.route('https://files.harbour.example/**', (route) => route.fulfill({ json: TREES }));
  await page.route('https://gone.harbour.example/**', (route) => route.abort());
  const wms = (route) => {
    const { searchParams } = new URL(route.request().url());
    if (searchParams.get('request') === 'GetCapabilities') return route.fulfill({ contentType: 'text/xml', body: WMS_CAPABILITIES });
    tiles.push(searchParams.get('layers'));
    return route.fulfill({ contentType: 'image/png', body: TILE });
  };
  await page.route('https://maps.harbour.example/**', wms);
  await page.route('https://ows.terrestris.de/**', wms);

  await page.goto('/twin/harbour');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
  const catalogue = page.getByRole('complementary', { name: 'Catalogue' });
  const rows = catalogue.getByTestId('open-dataset');
  const folder = (name) => catalogue.getByRole('button', { name, exact: true });
  const card = page.locator('[data-map-card]');
  await expect(folder('City data')).toBeVisible();
  expect(outside).toEqual([]);

  await folder('City data').click();
  await expect(rows).toHaveCount(20);
  expect(new Set(outside.map((request) => request.url())).size).toBe(1);
  await catalogue.getByRole('button', { name: 'Show more' }).click();
  await expect(rows).toHaveCount(23);
  await catalogue.getByRole('button', { name: 'Add Trees 22' }).click();
  await expect(catalogue.getByTestId('entry-outcome')).toContainText('1 features');
  await expect(card.getByTestId('agent-layer-row')).toHaveText(/Trees 22/);
  await expect(page.getByText('Not available in chat')).toHaveCount(0);
  await folder('City data').click();

  await folder('Background maps').click();
  await rows.filter({ hasText: 'Topographic WMS' }).first().getByRole('button').click();
  await expect(card.getByTestId('listed-layer-row')).toHaveText(/Topographic WMS/);
  await expect.poll(() => tiles.length, { timeout: 30000 }).toBeGreaterThan(0);
  await folder('Background maps').click();

  await folder('Closed portal').click();
  await expect(catalogue.getByTestId('portal-problem')).toHaveText('This list is not available at the moment.');
  expect(outside.filter((request) => request.headers().authorization)).toEqual([]);
});
