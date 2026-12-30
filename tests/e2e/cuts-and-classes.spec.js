import { test, expect } from './console-guard';
import { openMapCardTab, openTool, MAP_CARD } from './panel-helpers';
import { serveEmptyServices, signIn } from './terrain-heights';

const BOOT_TIMEOUT = 60_000;
const UNSIGNED_TOKEN = `header.${btoa(JSON.stringify({ sub: 'ada' }))}.signature`;

const square = (west, people) => ({
  type: 'Feature',
  properties: { people },
  geometry: {
    type: 'Polygon',
    coordinates: [[[west, 46], [west + 0.01, 46], [west + 0.01, 46.01], [west, 46.01], [west, 46]]],
  },
});
const collection = (features) => ({ type: 'FeatureCollection', features });
const PLOTS = collection([7, 7.02, 7.04, 7.06].map((west, index) => square(west, [1, 2, 40, 90][index])));
const ROAD = collection([
  { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[6.99, 46.005], [7.035, 46.005]] } },
]);

async function openMap(page, layers) {
  await page.addInitScript(() => {
    localStorage.setItem('viewtopia-first-run', 'dismissed');
    localStorage.setItem('viewtopia-tour-done', '1');
  });
  await page.goto('/');
  await page.waitForFunction(() => !!window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: BOOT_TIMEOUT });
  for (const [layer_name, geojson] of Object.entries(layers)) {
    await page.evaluate((args) => window.__viewtopiaRunAction({ name: 'data.add_geojson', args }), { geojson, layer_name });
  }
}

async function choose(page, panel, label, option) {
  await panel.getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

test('areas are cut with a line, buffered with square corners and classed at natural breaks', async ({ page }) => {
  await openMap(page, { Plots: PLOTS, Road: ROAD });
  await openTool(page, 'Data', 'Geoprocessing');
  const panel = page.locator('.panel-dock').filter({ hasText: 'Geoprocessing' });
  await choose(page, panel, 'Input layer', 'Plots');
  await choose(page, panel, 'Corners', 'Square');
  await expect(panel.getByRole('textbox', { name: 'Segments' })).toHaveCount(0);
  await panel.getByRole('button', { name: 'Run tool' }).click();
  await expect(panel.getByText('Buffer: 4 features')).toBeVisible({ timeout: 30_000 });

  await choose(page, panel, 'Tool', 'Cut areas with lines');
  await choose(page, panel, 'Line layer', 'Road');
  await panel.getByRole('button', { name: 'Run tool' }).click();
  await expect(panel.getByText('Cut areas with lines: 6 features')).toBeVisible();

  await choose(page, panel, 'Tool', 'Skeleton of areas');
  await panel.getByRole('button', { name: 'Run tool' }).click();
  await expect(panel.getByText('Skeleton of areas: 20 features')).toBeVisible();
  await panel.getByRole('button', { name: 'Add as layer' }).click();
  await page.keyboard.press('Escape');

  await openMapCardTab(page, /^Layers/);
  const card = page.locator(MAP_CARD);
  await expect(card.getByText('Skeleton of areas')).toBeVisible();
  await card.getByText('Plots', { exact: true }).click();
  await page.getByTestId('agent-layer-symbology-kind').click();
  await page.getByRole('option', { name: 'Graduated' }).click();
  await page.getByTestId('agent-layer-classes').fill('3');
  await page.getByTestId('agent-layer-method').click();
  await page.getByRole('option', { name: 'Natural breaks' }).click();
  await expect(page.getByTestId('agent-layer-legend-class')).toHaveCount(3);
  await expect(page.getByTestId('agent-layer-legend-class').nth(1)).toHaveAttribute('title', 'people: 40 to 90');
});

test('a piece of a model is cut out along an area layer and downloaded', async ({ page }) => {
  const requests = [];
  let polls = 0;
  await signIn(page, UNSIGNED_TOKEN);
  await serveEmptyServices(page);
  await page.route(
    (url) => /^\/(tiles\/v1\/(assets|exports)|v1)(\/|$)/.test(url.pathname),
    (route, request) => {
      const { pathname } = new URL(request.url());
      if (pathname === '/tiles/v1/assets') {
        return route.fulfill({ json: [{ id: 'office', name: 'office.ifc', asset_type: 'model', status: 'ready', tile_key: 'k' }] });
      }
      if (pathname === '/tiles/v1/exports/formats') return route.fulfill({ json: { formats: [] } });
      if (pathname === '/v1/assets/office') return route.fulfill({ json: { id: 7 } });
      if (pathname === '/v1/archives/3/download') return route.fulfill({ body: 'glb' });
      if (pathname === '/v1/archives' && request.method() === 'POST') {
        requests.push(request.postDataJSON());
        return route.fulfill({ json: { id: 3 } });
      }
      if (pathname === '/v1/archives') {
        if (requests.length === 0) return route.fulfill({ json: { items: [] } });
        polls += 1;
        const status = polls > 1 ? 'COMPLETE' : 'IN_PROGRESS';
        return route.fulfill({ json: { items: [{ id: 3, name: requests[0].name, format: 'GLTF', status, bytesArchived: 2048 }] } });
      }
      return route.fulfill({ json: [] });
    },
  );
  await openMap(page, { Site: collection([PLOTS.features[0]]) });
  await openTool(page, 'Tools', 'Export');
  await page.getByText('A piece of it').click();
  const panel = page.getByTestId('cut-out-piece');
  await choose(page, panel, 'Model, scan or terrain', 'office.ifc');
  await expect(panel.getByRole('combobox', { name: 'Area' })).toHaveValue('Site');
  await panel.getByRole('button', { name: 'Cut out' }).click();
  await expect(panel.getByText('being cut')).toBeVisible();
  await expect(panel.getByText('2 KB')).toBeVisible({ timeout: 10_000 });
  expect(requests).toEqual([
    {
      name: 'office.ifc, Site',
      assetIds: [7],
      type: 'CLIP_POLYGON',
      format: 'GLTF',
      clipPolygon: { type: 'Polygon', coordinates: PLOTS.features[0].geometry.coordinates },
    },
  ]);
  const download = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Download office.ifc, Site' }).click();
  expect((await download).suggestedFilename()).toBe('office.ifc, Site.glb');
});
