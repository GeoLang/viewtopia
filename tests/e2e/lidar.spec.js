import { readFileSync } from 'node:fs';
import { test, expect } from './console-guard';
import { openTool } from './panel-helpers';

const BOOT_TIMEOUT = 60_000;
const TILE_KEY = 'a'.repeat(32);
const TILE = readFileSync(new URL('fixtures/assets_orthophoto.png', import.meta.url));
const SCAN = {
  points: 11_512_088,
  width_metres: 1000,
  depth_metres: 1000,
  spacing_metres: 0.2947,
  suggested_cell_size: 1,
  crs: 'EPSG:2056',
  no_rasters_because: null,
  cleaned: null,
};
const CLEANED = {
  points_read: 11_512_088,
  points_written: 10_955_522,
  stray_points: 556_566,
  ground_points: 5_163_991,
  colored_points: null,
  notes: [],
};

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

async function routeServices(page) {
  const seen = { runs: [], uploads: [], tiles: [] };
  const assets = [];
  await page.route(
    (url) => /^\/(agora|agent|tiles|api)\//.test(url.pathname),
    (route, request) => {
      const { pathname, searchParams } = new URL(request.url());
      const path = pathname.replace('/tiles/v1', '');
      if (pathname.endsWith('/health')) return json(route, { status: 'stubbed' });
      if (pathname === '/agent/models') return json(route, { active: null, profiles: [] });
      if (pathname === '/agent/sessions/new') return json(route, { id: 's-1', name: 'Session 1' });
      if (path === '/users/me') return json(route, { id: 'ada', role: 'editor' });
      if (path === '/assets' && request.method() === 'POST') {
        seen.uploads.push(request.postData());
        assets.push({ id: 'scan', name: 'bern.las', asset_type: 'pointcloud', status: 'uploading', tile_key: TILE_KEY });
        return json(route, assets[0], 201);
      }
      if (path === '/assets') return json(route, assets);
      if (path === '/assets/scan/scan') return json(route, SCAN);
      if (path === '/assets/result/scan') return json(route, { ...SCAN, cleaned: CLEANED });
      if (path === '/scan-ops') {
        const body = request.postDataJSON();
        seen.runs.push(body);
        const assetType = body.product.kind === 'cleaned_scan' ? 'pointcloud' : 'imagery';
        return json(route, { id: 'result', name: body.name, asset_type: assetType, tile_key: TILE_KEY, job_id: 'job' }, 202);
      }
      if (path === '/jobs/job') return json(route, { status: 'done', error: null });
      if (path.endsWith('/imagery/tilejson.json')) {
        const summary = {
          kind: 'values',
          bands: [{ lowest: 495.6, highest: 575.1, mean: 540.2 }],
          ground: { points: 5_218_908, found_by_the_filter: false },
        };
        return json(route, { bounds: [7.43, 46.93, 7.45, 46.95], summary });
      }
      if (path === '/assets/result/scan.laz') {
        return route.fulfill({ contentType: 'application/vnd.laszip', body: 'LASF' });
      }
      if (path.startsWith('/assets/result/imagery/')) {
        seen.tiles.push(searchParams.get('tile_key'));
        return route.fulfill({ contentType: 'image/png', body: TILE });
      }
      return json(route, []);
    },
  );
  return seen;
}

test('a scan is uploaded, gives a terrain model on the map, and is cleaned', async ({ page }) => {
  const seen = await routeServices(page);
  await page.addInitScript(() => {
    localStorage.setItem('viewtopia-first-run', 'dismissed');
    localStorage.setItem('viewtopia-tour-done', '1');
    const token = `header.${btoa(JSON.stringify({ sub: 'ada' }))}.signature`;
    localStorage.setItem('viewtopia_auth', JSON.stringify({ user: { name: 'ada' }, token }));
  });
  await page.goto('/');
  await page.waitForFunction(() => !!window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: BOOT_TIMEOUT });
  await openTool(page, 'Analysis', 'Lidar');
  const panel = page.getByTestId('lidar-panel');

  await panel.getByRole('textbox', { name: 'Coordinate system of the upload' }).fill('EPSG:2056');
  await panel.locator('input[type="file"]').setInputFiles({
    name: 'bern.las',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('LASF'),
  });
  await expect(panel.getByTestId('lidar-scan-facts')).toContainText('11,512,088 points');
  expect(seen.uploads[0]).toMatch(/name="crs"\s+EPSG:2056/);

  await panel.getByRole('textbox', { name: /^Cell size/ }).fill('0.5');
  await panel.getByRole('button', { name: 'Run' }).click();
  await expect(panel.getByTestId('raster-tools-summary')).toContainText('495.6');
  await expect(panel.getByText('5,218,908 ground points')).toBeVisible();
  expect(seen.runs[0]).toMatchObject({ input: 'scan', cell_size: 0.5, product: { kind: 'terrain_model' } });
  await expect.poll(() => seen.tiles.length).toBeGreaterThan(0);
  expect(new Set(seen.tiles)).toEqual(new Set([TILE_KEY]));

  await panel.getByRole('combobox', { name: 'Result', exact: true }).click();
  await page.getByRole('option', { name: 'Cleaned scan' }).click();
  await panel.getByRole('button', { name: 'Run' }).click();
  await expect(panel.getByTestId('raster-tools-summary')).toContainText('Stray points removed556,566');
  await expect(panel.getByRole('alert')).toContainText('CesiumJS globe');
  const download = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Download LAZ' }).click();
  expect((await download).suggestedFilename()).toBe('Cleaned scan of bern.las.laz');
});
