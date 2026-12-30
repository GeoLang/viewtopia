import { readFileSync } from 'node:fs';
import { test, expect } from './console-guard';
import { openTool } from './panel-helpers';

const BOOT_TIMEOUT = 60_000;
const TILE_KEY = 'a'.repeat(32);
const TILE = readFileSync(new URL('fixtures/assets_orthophoto.png', import.meta.url));
const SAMPLES = {
  type: 'FeatureCollection',
  features: [[7.6, 12], [7.61, 80], [7.62, 'below 5']].map(([longitude, lead]) => ({
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [longitude, 46.6] },
    properties: { lead },
  })),
};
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

test('a surface is made from a point layer and drawn with its variogram', async ({ page }) => {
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
  await page.goto('/');
  await page.waitForFunction(() => !!window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: BOOT_TIMEOUT });
  await page.evaluate(
    (geojson) => window.__viewtopiaRunAction({ name: 'data.add_geojson', args: { geojson, layer_name: 'Soil' } }),
    SAMPLES,
  );
  await openTool(page, 'Analysis', 'Surface from points');
  const panel = page.getByTestId('surface-panel');
  await panel.getByRole('combobox', { name: 'Layer with points' }).click();
  await page.getByRole('option', { name: 'Soil' }).click();
  await panel.getByRole('combobox', { name: 'Column with the values' }).click();
  await page.getByRole('option', { name: 'lead' }).click();
  await expect(panel.getByTestId('surface-left-out')).toContainText('1 of 3 points');
  await panel.getByRole('button', { name: 'Make the surface' }).click();

  await expect(panel.getByTestId('surface-quality')).toContainText('Typical error 23.125');
  await expect(panel.getByTestId('variogram').locator('path')).toBeVisible();
  expect(seen.surfaces).toEqual([
    { points: [[7.6, 46.6, 12], [7.61, 46.6, 80]], method: 'kriging', name: 'Kriging of lead, Soil' },
  ]);
  await expect.poll(() => seen.tileKeys.length).toBeGreaterThan(0);
  expect(new Set(seen.tileKeys)).toEqual(new Set([TILE_KEY]));
});
