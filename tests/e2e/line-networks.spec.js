import { test, expect } from './console-guard';
import { openTool, PANEL } from './panel-helpers';

const BOOT_TIMEOUT = 60_000;

const line = (name, coordinates) => ({
  type: 'Feature',
  geometry: { type: 'LineString', coordinates },
  properties: { name },
});
const MAINS = {
  type: 'FeatureCollection',
  features: [
    line('main', [[-79.4, 43.65], [-79.38, 43.65]]),
    line('feeder', [[-79.39, 43.655], [-79.39, 43.65]]),
    line('outlet', [[-79.38, 43.65], [-79.38, 43.645]]),
    line('crossing', [[-79.385, 43.652], [-79.385, 43.648]]),
  ],
};

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function routePtolemy(page) {
  const datasets = [];
  const find = (id) => datasets.find((dataset) => dataset.id === id);
  const routes = {
    'GET /datasets': () => datasets.map(({ id, name }) => ({ id, name, geometry_type: 'line_string', visibility: 'private', project_id: null, created_by: 'ada' })),
    'POST /datasets': (_, { dataset, junctions, edges }) => {
      const id = `d${datasets.length + 1}`;
      datasets.push({ id, name: dataset.name, junctions, edges });
      return { id, name: dataset.name, geometry_type: 'line_string', visibility: 'private', project_id: null, created_by: 'ada' };
    },
    'DELETE /datasets': ({ id }) => {
      datasets.splice(datasets.findIndex((dataset) => dataset.id === id), 1);
      return {};
    },
    'GET /datasets/metadata': () => ({ attribution: null }),
    'GET /datasets/branches': ({ id }) => [{ id, name: 'main' }],
    'GET /branches/features': ({ edges }) => ({
      features: edges.map(({ geometry_wkb_hex, properties }, index) => ({
        id: `f${index}`,
        geometry_wkb: [...Buffer.from(geometry_wkb_hex, 'hex')],
        properties,
      })),
    }),
    'GET /datasets/networks': ({ id, name }) => [{ id, name }],
    'GET /networks/junctions': ({ junctions }) =>
      junctions.map((coordinates, index) => ({ id: `j${index}`, geometry: { type: 'Point', coordinates } })),
    'GET /networks/edges': ({ edges }) =>
      edges.map(({ from, to }, index) => ({
        feature_id: `f${index}`,
        from_junction: `j${from}`,
        to_junction: `j${to}`,
        enabled: true,
      })),
  };
  await page.route(
    (url) => url.pathname.startsWith('/api/v1/'),
    (route, request) => {
      const [, collection, id, resource] = new URL(request.url()).pathname.replace('/api/v1', '').split('/');
      const key = `${request.method()} /${collection}${resource ? `/${resource}` : ''}`;
      const answer = routes[key];
      if (!answer) return json(route, []);
      return json(route, answer(find(id), request.postDataJSON()));
    },
  );
}

async function routeOtherServices(page) {
  await page.route(
    (url) => /^\/(agora|agent|tiles)\//.test(url.pathname),
    (route, request) => {
      const { pathname } = new URL(request.url());
      if (pathname === '/agent/models') return json(route, { active: null, profiles: [] });
      if (pathname === '/agent/sessions/new') return json(route, { id: 's-1', name: 'Session 1' });
      return json(route, []);
    },
  );
}

const resultLines = (page) =>
  page.evaluate(() => {
    const map = window.__viewtopiaMap;
    const id = Object.keys(map.getStyle().sources).find((source) => source.startsWith('agent-layer-network-result'));
    if (!id) return [];
    return map
      .getSource(id)
      .serialize()
      .data.features.filter(({ geometry }) => geometry.type === 'LineString')
      .map(({ properties }) => properties.name)
      .sort();
  });

async function clickMap(page, position) {
  const point = await page.evaluate((lonLat) => {
    const map = window.__viewtopiaMap;
    const { x, y } = map.project(lonLat);
    const canvas = map.getCanvas().getBoundingClientRect();
    return { x: x + canvas.x, y: y + canvas.y };
  }, position);
  await page.mouse.click(point.x, point.y);
}

test('an imported line layer becomes a network that a click on the map traces', async ({ page }, testInfo) => {
  await routePtolemy(page);
  await routeOtherServices(page);
  await page.addInitScript(() => {
    localStorage.setItem('viewtopia-first-run', 'dismissed');
    localStorage.setItem('viewtopia-tour-done', '1');
    const token = `header.${btoa(JSON.stringify({ sub: 'ada' }))}.signature`;
    localStorage.setItem('viewtopia_auth', JSON.stringify({ user: { name: 'ada' }, token }));
  });
  await page.goto('/');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: BOOT_TIMEOUT });

  await openTool(page, 'Data', 'Data Sources');
  const sources = page.locator(PANEL).filter({ hasText: 'Data Sources' });
  await sources.getByRole('tab', { name: 'Files' }).click();
  await sources.locator('input[type="file"]:not([webkitdirectory])').setInputFiles({
    name: 'mains.geojson',
    mimeType: 'application/geo+json',
    buffer: Buffer.from(JSON.stringify(MAINS)),
  });
  await expect(sources.getByTestId('import-status')).toHaveText('mains.geojson: 4 features');
  await page.keyboard.press('Escape');

  await openTool(page, 'Analysis', 'Networks');
  const panel = page.getByTestId('networks-panel');
  await panel.getByRole('button', { name: 'New network from a layer' }).click();
  await panel.getByRole('combobox', { name: 'Line layer' }).click();
  await page.getByRole('option', { name: 'mains' }).click();
  await panel.getByLabel('Name', { exact: true }).fill('Water mains');
  await panel.getByRole('button', { name: 'Save network' }).click();
  await expect(panel.getByTestId('network-size')).toHaveText('5 lines, 7 junctions');

  await panel.getByRole('button', { name: 'Start', exact: true }).click();
  await clickMap(page, [-79.39, 43.655]);
  await panel.getByRole('button', { name: 'Calculate' }).click();
  // pyproj: 555.6 m of feeder, 806.6 m of main and 555.6 m of outlet
  await expect(panel.getByTestId('network-result')).toContainText('1.918 km');
  await expect.poll(() => resultLines(page)).toEqual(['feeder', 'main', 'outlet']);
  await page.screenshot({ path: testInfo.outputPath('trace.png') });

  await panel.getByRole('combobox', { name: 'Question' }).click();
  await page.getByRole('option', { name: 'Separate parts' }).click();
  const download = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Calculate' }).click();
  await expect(panel.getByTestId('network-result')).toContainText('Parts not joined to each other2');
  await panel.getByRole('button', { name: 'Download GeoJSON' }).click();
  expect((await download).suggestedFilename()).toBe('separate-parts.geojson');

  await panel.getByRole('button', { name: 'Delete Water mains' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete "Water mains"?' });
  await expect(dialog).toContainText('This deletes 5 lines and 7 junctions');
  await page.screenshot({ path: testInfo.outputPath('delete.png') });
  await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(panel.getByTestId('network-size')).toHaveCount(0);
  await expect.poll(() => resultLines(page)).toEqual([]);
});
