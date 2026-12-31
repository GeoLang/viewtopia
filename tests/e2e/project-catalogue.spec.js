import { readFileSync } from 'node:fs';
import { allowConsoleError, test, expect } from './console-guard';
import { serveBasemapsLocally } from './local-basemap';
import { openTool } from './panel-helpers';
import { serveEmptyServices } from './terrain-heights';

const WMS_CAPABILITIES = readFileSync(new URL('../unit/fixtures/capabilities/wms.xml', import.meta.url), 'utf8');
const WMS = 'https://ows.terrestris.de/osm/service';
const TILE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8Dwn4EIwDiqEAAxcQP9hiXvUAAAAABJRU5ErkJggg==', 'base64');

const PARCELS = '11111111-1111-4111-8111-111111111111';
// point (10 50), far from the view that the editor saves
const POINT_WKB = [1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 36, 64, 0, 0, 0, 0, 0, 0, 73, 64];
const LISTING = {
  id: PARCELS, name: 'Parcels', description: 'Every parcel', license: 'City', license_url: null, attribution: 'City of Parcels', version: '1',
  published_at: '2026-12-31', coverage: [10, 50, 10, 50], feature_count: 1, geometry_type: 'point', visibility: 'public', branch_id: 'b1', changed_since_version: false,
};
const DATASET_ANSWERS = {
  '/catalog/search': [LISTING],
  [`/datasets/${PARCELS}/branches`]: [{ id: 'b1', name: 'main' }],
  [`/datasets/${PARCELS}/metadata`]: LISTING,
  '/branches/b1': { dataset_id: PARCELS },
  '/branches/b1/features/count': { count: 1 },
  '/branches/b1/features': { features: [{ id: 'f1', geometry_wkb: POINT_WKB, properties: {} }] },
};

function projectServer() {
  const states = new Map();
  let version = 0;
  const serve = async (page, { user, role }) => {
    await serveEmptyServices(page);
    const about = { description: null, created_by: 'ada', created_at: '', updated_at: '', role };
    await page.route('**/api/v1/workspaces', (route) => route.fulfill({ json: [{ id: 'w1', name: 'City', ...about }] }));
    await page.route('**/api/v1/projects', (route) => route.fulfill({ json: [{ id: 'p1', workspace_id: 'w1', name: 'Harbour', ...about }] }));
    await page.route('**/api/v1/projects/p1/state/*', (route, request) => {
      const { pathname, searchParams } = new URL(request.url());
      const key = pathname.split('/').at(-1);
      const stored = states.get(key);
      if (request.method() === 'GET') return stored ? route.fulfill({ json: stored }) : route.fulfill({ status: 404, body: 'not set' });
      if (searchParams.get('expected_updated_at') !== (stored?.updated_at ?? 'none')) return route.fulfill({ status: 409, body: 'changed' });
      version += 1;
      const saved = { value: request.postDataJSON(), updated_at: `v${version}`, updated_by: user };
      states.set(key, saved);
      return route.fulfill({ json: saved });
    });
    await page.route(
      (url) => url.pathname.replace('/api/v1', '') in DATASET_ANSWERS,
      (route) => route.fulfill({ json: DATASET_ANSWERS[new URL(route.request().url()).pathname.replace('/api/v1', '')] }),
    );
    await page.route('**/plumb/layers', (route) => route.fulfill({ json: [{ name: 'hillshade', kind: 'raster' }] }));
    await page.route('**/plumb/tiles/**', (route) => route.fulfill({ contentType: 'image/png', body: TILE }));
    await page.route(`${WMS}**`, (route) =>
      route.request().url().includes('GetCapabilities')
        ? route.fulfill({ contentType: 'text/xml', body: WMS_CAPABILITIES })
        : route.fulfill({ contentType: 'image/png', body: TILE }),
    );
    // ptolemy answers 404 for a state that nobody has saved
    allowConsoleError(page, /Failed to load resource.*\/state\/(map|twin)/);
    await page.addInitScript((subject) => {
      localStorage.setItem('viewtopia-first-run', 'dismissed');
      localStorage.setItem('viewtopia-tour-done', '1');
      const token = `header.${btoa(JSON.stringify({ sub: subject }))}.signature`;
      localStorage.setItem('viewtopia_auth', JSON.stringify({ user: { name: subject }, token }));
    }, user);
    await page.goto('/');
    await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
  };
  return { serve, savedPage: () => states.get('twin')?.value };
}

const outline = (items) => items.map((item) => (item.children ? { [item.name]: outline(item.children) } : item.name));

async function openCatalogueEditor(page) {
  await page.getByRole('button', { name: 'Harbour' }).click();
  await page.getByRole('menuitem', { name: 'Public page' }).click();
  const panel = page.getByTestId('public-page-panel');
  await panel.getByRole('tab', { name: 'Catalogue' }).click();
  return panel;
}

async function addFolder(panel, name) {
  await panel.getByRole('button', { name: 'New folder' }).click();
  await panel.getByLabel('Name', { exact: true }).fill(name);
  await panel.getByRole('button', { name: 'Save' }).click();
  await panel.getByRole('button', { name: `Edit ${name}` }).click();
}

async function drag(page, handle, target, share) {
  const from = await handle.boundingBox();
  const to = await target.boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 5, from.y + 5);
  await page.mouse.move(to.x + 20, to.y + to.height * share, { steps: 5 });
  await page.mouse.up();
}

test('an editor arranges a catalogue, and a viewer of the project adds its layers', async ({ page, browser }) => {
  const server = projectServer();
  await server.serve(page, { user: 'ada', role: 'owner' });
  const editor = await openCatalogueEditor(page);
  await addFolder(editor, 'Nature');
  await addFolder(editor, 'Roads');

  await editor.getByRole('button', { name: 'Add entries' }).click();
  await editor.getByLabel('Add from').click();
  await page.getByRole('option', { name: 'Address of a map service' }).click();
  await editor.getByPlaceholder('Service URL').fill(WMS);
  await editor.getByRole('button', { name: 'Show layers' }).click();
  await editor.getByLabel('Filter the list').fill('topo-wms');
  await editor.getByRole('button', { name: 'Add Topographic WMS - by terrestris' }).first().click();
  await expect(editor.getByTestId('ogc-status')).toContainText('is in the catalogue');
  await editor.getByLabel('Add from').click();
  await page.getByRole('option', { name: 'Live layers of this server' }).click();
  await editor.getByRole('button', { name: 'Add hillshade' }).click();
  const topographic = 'Topographic WMS - by terrestris';
  await expect.poll(() => outline(server.savedPage().catalogue)).toEqual([{ Nature: [] }, { Roads: [] }, topographic, 'hillshade']);
  await editor.getByRole('button', { name: 'Add entries' }).click();

  const handle = (name) => editor.getByRole('button', { name: `Move ${name}` });
  const row = (name) => editor.locator('[data-item-row]').filter({ hasText: name });
  await drag(page, handle('hillshade'), row('Nature'), 0.5);
  await expect.poll(() => outline(server.savedPage().catalogue)).toEqual([{ Nature: ['hillshade'] }, { Roads: [] }, topographic]);
  await drag(page, handle(topographic), row('hillshade'), 0.2);
  await expect.poll(() => outline(server.savedPage().catalogue)).toEqual([{ Nature: [topographic, 'hillshade'] }, { Roads: [] }]);

  await handle(topographic).focus();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => outline(server.savedPage().catalogue)).toEqual([{ Nature: ['hillshade'] }, topographic, { Roads: [] }]);
  await expect(handle(topographic)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => outline(server.savedPage().catalogue)).toEqual([{ Nature: ['hillshade'] }, { Roads: [] }, topographic]);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => outline(server.savedPage().catalogue)).toEqual([{ Nature: ['hillshade'] }, { Roads: [topographic] }]);

  await row('hillshade').getByRole('button', { name: 'Edit hillshade' }).click();
  await editor.getByLabel('Description').fill('**Relief** of the [land](https://land.example)');
  await editor.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => JSON.stringify(server.savedPage())).toContain('**Relief**');
  expect(JSON.stringify(server.savedPage())).not.toMatch(/tile_key|\/plumb\/|localhost/);

  await editor.getByRole('button', { name: 'Edit hillshade' }).click();
  await editor.getByRole('button', { name: 'Add entries' }).click();
  await editor.getByLabel('Add from').click();
  await page.getByRole('option', { name: 'Published datasets' }).click();
  await editor.getByRole('button', { name: 'Add Parcels' }).click();
  await expect(editor.getByRole('button', { name: 'Edit Parcels' })).toBeVisible();
  await openTool(page, 'Data', 'Catalogue');
  await page.getByTestId('catalogue-entry').filter({ hasText: 'Parcels' }).click();
  await page.getByRole('button', { name: 'Add to map' }).click();
  await expect(page.getByRole('button', { name: 'On the map' })).toBeVisible();
  await page.evaluate(() => window.__viewtopiaMap.jumpTo({ center: [7.45, 43.75], zoom: 9 }));
  await page.getByRole('button', { name: 'Harbour' }).click();
  await page.getByRole('menuitem', { name: 'Public page' }).click();
  await editor.getByRole('button', { name: 'Use the current view as the start view' }).click();
  await expect.poll(() => server.savedPage().start?.entries).toHaveLength(1);

  const context = await browser.newContext();
  const visitor = await context.newPage();
  await serveBasemapsLocally(visitor);
  await server.serve(visitor, { user: 'grace', role: 'viewer' });
  await openTool(visitor, 'Data', 'Catalogue');
  const catalogue = visitor.getByTestId('project-catalogue-panel');
  await expect(catalogue.getByText('hillshade')).toHaveCount(0);
  await catalogue.getByRole('button', { name: 'Nature' }).click();
  await catalogue.getByRole('button', { name: 'hillshade' }).click();
  await expect(catalogue.getByRole('link', { name: 'land' })).toHaveAttribute('href', 'https://land.example');
  await catalogue.getByRole('button', { name: 'Add to map' }).click();
  await expect(catalogue.getByRole('button', { name: 'On the map' })).toBeDisabled();
  await catalogue.getByLabel('Search the catalogue').fill('topographic roads');
  await catalogue.getByRole('button', { name: topographic }).click();
  const tile = visitor.waitForRequest((request) => request.url().startsWith(WMS) && request.url().includes('GetMap'));
  await catalogue.getByRole('button', { name: 'Add to map' }).click();
  expect(new URL((await tile).url()).searchParams.get('layers')).toBe('TOPO-WMS');

  const card = visitor.locator('[data-map-card]');
  await expect(card.getByTestId('listed-layer-row')).toHaveCount(2);
  await card.getByTestId('listed-layer-row').filter({ hasText: 'hillshade' }).click();
  await card.getByRole('button', { name: 'Remove' }).click();
  await expect(card.getByTestId('listed-layer-row')).toHaveCount(1);
  await visitor.keyboard.press('Control+z');
  await expect(card.getByTestId('listed-layer-row')).toHaveCount(2);

  await visitor.evaluate(() => window.__viewtopiaMap.jumpTo({ center: [0, 0], zoom: 3 }));
  await catalogue.getByRole('button', { name: 'Go to the start view' }).click();
  await expect(card.getByTestId('agent-layer-row')).toHaveCount(1);
  const center = () => visitor.evaluate(() => window.__viewtopiaMap.getCenter().toArray().map((degrees) => Number(degrees.toFixed(2))));
  await expect.poll(center).toEqual([7.45, 43.75]);
  await visitor.waitForTimeout(1000);
  expect(await center()).toEqual([7.45, 43.75]);
  await context.close();
});
