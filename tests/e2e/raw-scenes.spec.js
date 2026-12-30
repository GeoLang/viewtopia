import { readFileSync } from 'node:fs';
import { test, expect, allowConsoleError } from './console-guard';
import { openTool } from './panel-helpers';

const BOOT_TIMEOUT = 60_000;
const TILE_KEY = 'a'.repeat(32);
const TILE = readFileSync(new URL('fixtures/assets_orthophoto.png', import.meta.url));
const BOUNDS = [7.6, 46.6, 7.7, 46.7];
const image = (name, bands, cellSize) => ({ name, columns: 400, rows: 400, bands, polarisations: null, cell_size: cellSize, bounds: BOUNDS });
const SCENE = {
  id: 'scene',
  name: 'order.zip',
  deleted_at: '2030-01-01T00:00:00Z',
  images: [image('P/DIM_P.XML', 1, 0.5), image('MS/DIM_MS.XML', 4, 2)],
  unusable: [],
};
const TOO_LARGE = 'The scene is too large for cells of 0.1 m: a side has at most 65535 cells. Cells of 0.4 m fit.';

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

test('a delivery is uploaded once, refused at too small cells and then drawn', async ({ page }) => {
  allowConsoleError(page, /Failed to load resource.*400.*\/orthorectify/);
  const seen = { uploads: 0, runs: [], tileKeys: [] };
  await page.route(
    (url) => /^\/(agora|agent|tiles|api)\//.test(url.pathname),
    (route, request) => {
      const { pathname, searchParams } = new URL(request.url());
      const path = pathname.replace('/tiles/v1', '');
      if (pathname.endsWith('/health')) return json(route, { status: 'stubbed' });
      if (pathname === '/agent/models') return json(route, { active: null, profiles: [] });
      if (pathname === '/agent/sessions/new') return json(route, { id: 's-1', name: 'Session 1' });
      if (path === '/users/me') return json(route, { id: 'ada', role: 'editor' });
      if (path === '/scenes' && request.method() === 'POST') {
        seen.uploads += 1;
        return json(route, SCENE, 201);
      }
      if (path === '/scenes') return json(route, { scenes: [] });
      if (path === '/scenes/scene/orthorectify') {
        const body = request.postDataJSON();
        seen.runs.push(body);
        if (body.cell_size === 0.1) return json(route, { error: TOO_LARGE, finest_cell_size: 0.4 }, 400);
        return json(route, { id: 'result', name: body.name, asset_type: 'imagery', tile_key: TILE_KEY, job_id: 'job' }, 202);
      }
      if (path === '/jobs/job') return json(route, { status: 'done', error: null });
      if (path === '/assets/result/imagery/tilejson.json') {
        const summary = { kind: 'scene', cell_size: 0.4, columns: 500, rows: 500, share_of_scene: 1, polarisations: null };
        return json(route, { bounds: BOUNDS, summary });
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
  await openTool(page, 'Analysis', 'Raw satellite scene');
  const panel = page.getByTestId('raw-scene-panel');
  const chooser = page.waitForEvent('filechooser');
  await panel.getByRole('button', { name: 'Upload a scene' }).click();
  await (await chooser).setFiles([{ name: 'order.zip', mimeType: 'application/zip', buffer: Buffer.from('x') }]);
  await expect(panel.getByRole('combobox', { name: 'Image' })).toHaveValue('Colour, 4 bands, 2 m');
  await panel.getByRole('combobox', { name: 'Image' }).click();
  await page.getByRole('option', { name: 'Black and white, 0.5 m' }).click();
  await panel.getByRole('textbox', { name: 'Cell size, m' }).fill('0.1');
  await panel.getByRole('button', { name: 'Set it onto the terrain' }).click();
  await expect(panel.getByRole('alert')).toHaveText(TOO_LARGE);
  await panel.getByRole('button', { name: 'Use cells of 0.4 m' }).click();
  await panel.getByRole('button', { name: 'Set it onto the terrain' }).click();

  await expect(panel.getByTestId('raster-tools-summary')).toHaveText('500 x 500 cells of 0.4 m.');
  expect(seen.uploads).toBe(1);
  const run = { image: 'P/DIM_P.XML', terrain: 'terrain', name: 'order, Black and white, 0.5 m' };
  expect(seen.runs).toEqual([{ ...run, cell_size: 0.1 }, { ...run, cell_size: 0.4 }]);
  await expect.poll(() => seen.tileKeys.length).toBeGreaterThan(0);
  expect(new Set(seen.tileKeys)).toEqual(new Set([TILE_KEY]));
});
