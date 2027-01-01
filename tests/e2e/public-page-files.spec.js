import { readFileSync } from 'node:fs';
import { allowConsoleError, test, expect } from './console-guard';
import { serveEmptyServices } from './terrain-heights';

const TREES = '11111111-1111-4111-8111-111111111111';
const DRAWING = '22222222-2222-4222-8222-222222222222';
const PLAN = '33333333-3333-4333-8333-333333333333';
const REMOVED = '44444444-4444-4444-8444-444444444444';
const PDF = '%PDF-1.7\n%%EOF\n';
const ring = [[9.99, 49.99], [10.01, 49.99], [10.01, 50.01], [9.99, 49.99]];
const FILES = {
  [TREES]: { contentType: 'text/csv', body: 'kind;longitude;latitude\noak;10,000;50,0001\nmaple;10,0012;50,0012\n' },
  [DRAWING]: {
    contentType: 'application/geo+json',
    body: JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] }, properties: { use: 'park' } }] }),
  },
  [PLAN]: { contentType: 'application/pdf', body: PDF },
};
const file = (digit, name, file_id, format, changes = {}) => ({
  id: `${digit}0000000-0000-4000-8000-000000000000`, name, description: '', credit: '', licence: '', source: { kind: 'file', file_id, format }, ...changes,
});
const PAGE = {
  organisation: 'City of Harbour', title: 'Harbour twin', introduction: '',
  start: { renderer: 'maplibre', basemap: 'dark', camera: { lng: 10, lat: 50, height: 20000, heading: 0, pitch: -90, roll: 0 }, entries: ['b0000000-0000-4000-8000-000000000000'] },
  catalogue: [
    file('a', 'Trees', TREES, 'csv', { credit: 'Parks office' }),
    file('b', 'New park', DRAWING, 'geojson', { style: { color: '#ff0000' } }),
    file('c', 'Harbour plan', PLAN, 'pdf'),
    file('d', 'Removed file', REMOVED, 'csv'),
  ],
};

test('a visitor adds files to the map and downloads a PDF', async ({ page }) => {
  allowConsoleError(page, /Failed to load resource.*404/);
  const requested = [];
  await serveEmptyServices(page);
  await page.route('**/api/v1/twin-pages/harbour', (route) => route.fulfill({ json: PAGE }));
  await page.route('**/api/v1/twin-pages/harbour/files/*', (route) => {
    const id = new URL(route.request().url()).pathname.split('/').at(-1);
    requested.push({ id, authorization: route.request().headers().authorization });
    return route.fulfill(FILES[id] ?? { status: 404, body: 'file not found' });
  });
  const requestedIds = () => requested.map(({ id }) => id);

  await page.goto('/twin/harbour');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
  const catalogue = page.getByRole('complementary', { name: 'Catalogue' });
  const rows = page.locator('[data-map-card]').getByTestId('agent-layer-row');
  await expect(rows).toHaveText([/New park/]);
  expect(requestedIds()).toEqual([DRAWING]);

  await catalogue.getByRole('button', { name: 'Trees' }).click();
  await catalogue.getByRole('button', { name: 'Add to map' }).click();
  await expect(catalogue.getByTestId('entry-outcome')).toContainText('2 features');
  await expect(rows.filter({ hasText: 'Trees' })).toHaveCount(1);
  await expect(catalogue.getByRole('button', { name: 'On the map' })).toBeDisabled();
  await catalogue.getByRole('button', { name: 'Trees' }).click();

  await catalogue.getByRole('button', { name: 'Harbour plan' }).click();
  const downloading = page.waitForEvent('download');
  await catalogue.getByRole('button', { name: 'Download PDF' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('Harbour plan.pdf');
  expect(readFileSync(await download.path(), 'utf8')).toBe(PDF);
  await catalogue.getByRole('button', { name: 'Harbour plan' }).click();

  await catalogue.getByRole('button', { name: 'Removed file' }).click();
  await catalogue.getByRole('button', { name: 'Add to map' }).click();
  await expect(catalogue.getByTestId('entry-outcome')).toHaveText('This layer is not available at the moment. The file could not be read (HTTP 404).');
  expect(requestedIds()).toEqual([DRAWING, TREES, PLAN, REMOVED]);
  expect(requested.filter(({ authorization }) => authorization)).toEqual([]);
});
