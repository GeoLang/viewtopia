import { allowConsoleError, test, expect } from './console-guard';
import { serveEmptyServices } from './terrain-heights';

const PARCELS = '11111111-1111-4111-8111-111111111111';
const LOGO = '44444444-4444-4444-8444-444444444444';
const TILE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8Dwn4EIwDiqEAAxcQP9hiXvUAAAAABJRU5ErkJggg==', 'base64');
// point (10 50)
const POINT_WKB = [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 36, 64, 0, 0, 0, 0, 0, 0, 73, 64];
const entry = (digit, name, source) => ({ id: `${digit}0000000-0000-4000-8000-000000000000`, name, description: '', credit: '', licence: '', source });
const PAGE = {
  organisation: 'City of Harbour', title: 'Harbour twin', introduction: 'Plans of the **harbour**.', logo: LOGO,
  start: { renderer: 'maplibre', basemap: 'dark', camera: { lng: 10, lat: 50, height: 20000, heading: 0, pitch: -90, roll: 0 }, entries: ['a0000000-0000-4000-8000-000000000000'] },
  catalogue: [
    entry('a', 'Parcels', { kind: 'dataset', dataset_id: PARCELS }),
    { id: 'c0000000-0000-4000-8000-000000000000', name: 'Nature', description: '', children: [entry('b', 'Relief', { kind: 'live_raster', layer: 'hillshade' })] },
  ],
};
const ANSWERS = {
  '/api/v1/twin-pages/harbour': PAGE,
  [`/api/v1/datasets/${PARCELS}/branches`]: [{ id: 'b1', name: 'main' }],
  [`/api/v1/datasets/${PARCELS}/metadata`]: { attribution: 'City of Parcels' },
  '/api/v1/branches/b1': { dataset_id: PARCELS },
  '/api/v1/branches/b1/features/count': { count: 1 },
  '/api/v1/branches/b1/features': { features: [{ id: 'f1', geometry_wkb: POINT_WKB, properties: { owner: 'City' } }] },
  '/plumb/layers': [{ name: 'hillshade', kind: 'raster' }],
};

async function openAsVisitor(page, path) {
  const requests = [];
  page.on('request', (request) => requests.push(request));
  await serveEmptyServices(page);
  await page.route((url) => url.pathname in ANSWERS, (route) => route.fulfill({ json: ANSWERS[new URL(route.request().url()).pathname] }));
  await page.route('**/plumb/tiles/**', (route) => route.fulfill({ contentType: 'image/png', body: TILE }));
  await page.route(`**/twin-pages/harbour/files/${LOGO}`, (route) => route.fulfill({ contentType: 'image/png', body: TILE }));
  await page.route('**/api/v1/twin-pages/removed', (route) => route.fulfill({ status: 404, body: 'public page not found' }));
  await page.goto(path);
  return requests;
}
const mapReady = (page) => page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });

test('a visitor opens a public page, and the session of a signed-in person is not used', async ({ page }) => {
  await page.addInitScript(() => {
    const token = `header.${btoa(JSON.stringify({ sub: 'ada' }))}.signature`;
    localStorage.setItem('viewtopia_auth', JSON.stringify({ user: { name: 'ada' }, token }));
    localStorage.setItem('viewtopia-app', JSON.stringify({ state: { renderer: 'cesium', basemap: 'bright' }, version: 0 }));
    localStorage.setItem('viewtopia-active-project', 'p1');
  });
  const requests = await openAsVisitor(page, '/twin/harbour');
  await mapReady(page);
  await expect(page).toHaveTitle('Harbour twin');
  await expect(page.getByRole('img', { name: 'City of Harbour' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Made with GeoLang' })).toBeVisible();
  await expect(page.locator('[data-map-card]').getByTestId('agent-layer-row')).toHaveText(/Parcels/);
  const place = () => page.evaluate(() => window.__viewtopiaMap.getCenter().toArray().map(Math.round));
  await expect.poll(place).toEqual([10, 50]);

  const catalogue = page.getByRole('complementary', { name: 'Catalogue' });
  await expect(catalogue.getByText('Plans of the harbour.')).toBeVisible();
  await catalogue.getByRole('button', { name: 'Close the introduction' }).click();
  await expect(catalogue.getByText('Plans of the harbour.')).toHaveCount(0);
  expect(requests.filter((request) => request.url().includes('/plumb/'))).toEqual([]);
  await catalogue.getByRole('button', { name: 'Nature' }).click();
  await catalogue.getByRole('button', { name: 'Relief' }).click();
  await catalogue.getByRole('button', { name: 'Add to map' }).click();
  await expect(page.locator('[data-map-card]').getByTestId('listed-layer-row')).toHaveText(/Relief/);

  await page.evaluate(() => window.__viewtopiaMap.fire('click', { point: window.__viewtopiaMap.project([10, 50]), lngLat: window.__viewtopiaMap.getCenter() }));
  await expect(page.locator('[data-panel-card]').getByText('owner')).toBeVisible();

  expect(requests.filter((request) => request.headers().authorization)).toEqual([]);
  expect(requests.filter((request) => /^\/(api\/v1\/(projects|workspaces)|agora)/.test(new URL(request.url()).pathname))).toEqual([]);
  const stored = await page.evaluate(() => ({ ...localStorage }));
  expect(Object.keys(stored).sort()).toEqual(['viewtopia-active-project', 'viewtopia-app', 'viewtopia_auth']);
  expect(JSON.parse(stored['viewtopia-app']).state).toEqual({ renderer: 'cesium', basemap: 'bright' });
});

test('a public page on a phone, embedded, and taken down', async ({ page }) => {
  allowConsoleError(page, /Failed to load resource.*twin-pages\/removed/);
  await page.setViewportSize({ width: 390, height: 780 });
  await openAsVisitor(page, '/twin/harbour');
  await mapReady(page);
  const catalogue = page.getByRole('complementary', { name: 'Catalogue' });
  await catalogue.getByRole('button', { name: 'Close the catalogue' }).click();
  await expect(catalogue).toHaveCount(0);
  await page.getByRole('button', { name: 'Layers' }).click();
  await expect(page.getByTestId('agent-layer-row')).toHaveText(/Parcels/);

  await page.goto('/twin/harbour?embed=1');
  await expect(page.getByRole('link', { name: 'Made with GeoLang' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open the full page' })).toHaveAttribute('href', /\/twin\/harbour$/);
  await expect(page.getByRole('heading', { name: 'Harbour twin' })).toHaveCount(0);

  await page.goto('/twin/removed');
  await expect(page.getByText('There is no page at this address. It may have been taken down.')).toBeVisible();
});
