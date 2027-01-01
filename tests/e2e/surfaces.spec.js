import { readFileSync } from 'node:fs';
import { test, expect } from './console-guard';
import { MAP_CARD, openMapCardTab } from './panel-helpers';
import { chooseSamples, SOIL } from './surface-helpers';
import { serveEmptyServices } from './terrain-heights';

const BOOT_TIMEOUT = 60_000;
const TILE_KEY = 'a'.repeat(32);
const TILE = readFileSync(new URL('fixtures/assets_orthophoto.png', import.meta.url));
const SUMMARY = {
  kind: 'values',
  bands: [{ lowest: 13, highest: 79, mean: 41.5 }],
  surface: {
    points: 2,
    averaged_points: 0,
    leave_one_out: { points: 2, root_mean_square_error: 23.125, mean_error: 0 },
    variogram: {
      model: 'spherical',
      nugget: 10,
      sill: 90,
      range: 850,
      lags: [{ distance: 300, semivariance: 60, pairs: 299 }],
      line: [[0, 10], [400, 70]],
    },
  },
};

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function openSoil(page) {
  await page.goto('/');
  await page.waitForFunction(() => !!window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: BOOT_TIMEOUT });
  await page.evaluate(
    (geojson) => window.__viewtopiaRunAction({ name: 'data.add_geojson', args: { geojson, layer_name: 'Soil' } }),
    SOIL,
  );
}

test('every method computes a surface in the browser without an account, from the panel and the chat', async ({ page }, testInfo) => {
  const sent = [];
  await serveEmptyServices(page);
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/tiles/v1/surfaces')) sent.push(request.url());
  });
  await openSoil(page);
  const panel = await chooseSamples(page, 'Soil');
  await expect(panel.getByTestId('surface-left-out')).toContainText('1 of 61 points');
  const result = panel.getByTestId('raster-tools-result');
  for (const method of ['Kriging', 'Kriging variance', 'Inverse distance', 'Smooth spline']) {
    await panel.getByRole('combobox', { name: 'Method' }).click();
    await page.getByRole('option', { name: method, exact: true }).click();
    await panel.getByRole('button', { name: 'Make the surface' }).click();
    await expect(result).toContainText(`${method} of lead, Soil`, { timeout: 60000 });
    await expect(result.getByTestId('surface-quality')).toContainText('Typical error');
    await expect(panel.getByTestId('variogram')).toHaveCount(method.startsWith('Kriging') ? 1 : 0);
  }
  const download = page.waitForEvent('download');
  await result.getByRole('button', { name: 'Download GeoTIFF' }).click();
  expect((await download).suggestedFilename()).toBe('Smooth spline of lead, Soil.tif');

  await page.evaluate(() =>
    window.__viewtopiaRunAction({ name: 'analysis.surface', args: { layer: 'Soil', column: 'lead', cell_size_m: 50 } }),
  );
  await expect(result).toContainText('Kriging of lead, Soil', { timeout: 60000 });
  await openMapCardTab(page, /^Layers/);
  await expect(page.locator(MAP_CARD).getByTestId('ordered-layer')).toHaveCount(6);
  await page.screenshot({ path: testInfo.outputPath('surfaces.png') });
  expect(sent).toEqual([]);
});

test('a surface over the limit of the browser is made on the server and drawn with its variogram', async ({ page }) => {
  const seen = { surfaces: [], tileKeys: [] };
  await page.route(
    (url) => /^\/(agora|agent|tiles|api)\//.test(url.pathname),
    (route, request) => {
      const { pathname, searchParams } = new URL(request.url());
      const path = pathname.replace('/tiles/v1', '');
      if (pathname.endsWith('/health')) return json(route, { status: 'stubbed' });
      if (pathname === '/agent/models') return json(route, { active: null, profiles: [] });
      if (pathname === '/agent/sessions/new') return json(route, { id: 's-1', name: 'Session 1' });
      if (path === '/users/me') return json(route, { id: 'ada', role: 'editor' });
      if (path === '/surfaces') {
        const body = request.postDataJSON();
        seen.surfaces.push(body);
        return json(route, { id: 'result', name: body.name, asset_type: 'imagery', tile_key: TILE_KEY, job_id: 'job' }, 202);
      }
      if (path === '/jobs/job') return json(route, { status: 'done', error: null });
      if (path === '/assets/result/imagery/tilejson.json') {
        return json(route, { bounds: [7.6, 46.6, 7.7, 46.7], summary: SUMMARY });
      }
      if (path.startsWith('/assets/result/imagery/')) {
        seen.tileKeys.push(searchParams.get('tile_key'));
        return route.fulfill({ contentType: 'image/png', body: TILE });
      }
      return json(route, []);
    },
  );
  await page.addInitScript(() => {
    localStorage.setItem('viewtopia-first-run', 'dismissed');
    localStorage.setItem('viewtopia-tour-done', '1');
    const token = `header.${btoa(JSON.stringify({ sub: 'ada' }))}.signature`;
    localStorage.setItem('viewtopia_auth', JSON.stringify({ user: { name: 'ada' }, token }));
  });
  await openSoil(page);
  const panel = await chooseSamples(page, 'Soil');
  await panel.getByLabel('Cell size, m').fill('0.5');
  await panel.getByRole('button', { name: 'Make the surface' }).click();

  await expect(panel.getByTestId('surface-quality')).toContainText('Typical error 23.125');
  await expect(panel.getByTestId('variogram').locator('path')).toBeVisible();
  expect(seen.surfaces).toMatchObject([{ method: 'kriging', cell_size: 0.5, name: 'Kriging of lead, Soil' }]);
  expect(seen.surfaces[0].points).toHaveLength(60);
  await expect.poll(() => seen.tileKeys.length).toBeGreaterThan(0);
  expect(new Set(seen.tileKeys)).toEqual(new Set([TILE_KEY]));
});
