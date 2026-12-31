import { readFileSync } from 'node:fs';
import { test, expect, allowConsoleError } from './console-guard';
import { openTool, PANEL } from './panel-helpers';

const BOOT_TIMEOUT = 60_000;
const TILE_KEY = 'a'.repeat(32);
const BOUNDS = [7.6, 46.6, 7.7, 46.7];
const REASON =
  'The area is too large for cells of 0.1 m. The finest cell size that fits is 0.49 m. A smaller area can fit too.';
const TILE = readFileSync(new URL('fixtures/assets_orthophoto.png', import.meta.url));
const SERVED_OPS = readFileSync(new URL('../unit/fixtures/raster-ops.json', import.meta.url), 'utf8');
const SERVED_IMAGE_CHOICES = readFileSync(new URL('../unit/fixtures/image-periods.json', import.meta.url), 'utf8');
const LINES = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: [[7.61, 46.61], [7.69, 46.69]] },
      properties: { elevation: 100 },
    },
  ],
};

const CHANGE = {
  kind: 'height_change',
  cut_cubic_metres: 1763,
  fill_cubic_metres: 1823,
  net_cubic_metres: 60,
  lowered_square_metres: 5100,
  raised_square_metres: 4900,
  unchanged_square_metres: 200,
  lowest: -2.1,
  highest: 3.4,
};

const LAND_COVER = {
  kind: 'classes',
  areas: [
    { value: 1, name: 'forest', square_metres: 50_000, color: '#3cf28a' },
    { value: 2, name: 'water', square_metres: 9_000, color: '#8a3cf2' },
  ],
  other_square_metres: 0,
  training: {
    classes: [
      { name: 'forest', examples: 1, samples: 40, right_share: null },
      { name: 'water', examples: 1, samples: 30, right_share: null },
    ],
    right_share: null,
    notes: ['"forest", "water": these examples are not enough to say how well the class is found.'],
  },
};

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

const ready = (id, name) => ({ id, name, asset_type: 'imagery', status: 'ready', tile_key: TILE_KEY });

async function routeServices(page) {
  const seen = { runs: [], uploads: [], tiles: [], colors: [], pollsOfJob: 0 };
  const assets = [ready('survey', 'survey-2020.tif')];
  await page.route(
    (url) => /^\/(agora|agent|tiles|api)\//.test(url.pathname),
    (route, request) => {
      const { pathname, searchParams } = new URL(request.url());
      const path = pathname.replace('/tiles/v1', '');
      const isPost = request.method() === 'POST';
      if (pathname.endsWith('/health')) return json(route, { status: 'stubbed' });
      if (pathname === '/agent/models') return json(route, { active: null, profiles: [] });
      if (pathname === '/agent/sessions/new') return json(route, { id: 's-1', name: 'Session 1' });
      if (path === '/users/me') return json(route, { id: 'ada', role: 'editor' });
      if (path === '/assets' && isPost) {
        seen.uploads.push(request.postData());
        assets.push(ready('dem', 'dem.tif'));
        return json(route, assets.at(-1), 201);
      }
      if (path === '/assets') return json(route, assets);
      if (path === '/raster-ops' && isPost) {
        const body = request.postDataJSON();
        seen.runs.push(body);
        if (body.op.kind === 'viewshed' && !body.cell_size) {
          return json(route, { error: REASON, finest_cell_size: 0.49 }, 400);
        }
        const isFeatures = body.op.kind === 'contours';
        return json(
          route,
          { ...ready('result', body.name), asset_type: isFeatures ? 'geojson' : 'imagery', status: 'uploading', job_id: 'job' },
          202,
        );
      }
      if (path === '/image-periods') return route.fulfill({ contentType: 'application/json', body: SERVED_IMAGE_CHOICES });
      if (path === '/raster-ops') return route.fulfill({ contentType: 'application/json', body: SERVED_OPS });
      if (path === '/jobs/job') {
        seen.pollsOfJob += 1;
        return json(route, { status: seen.pollsOfJob > 1 ? 'done' : 'running', error: null });
      }
      if (path.endsWith('/imagery/tilejson.json')) {
        if (seen.runs.at(-1)?.op.kind === 'height_change') return json(route, { bounds: BOUNDS, summary: CHANGE });
        if (seen.runs.at(-1)?.op.kind === 'land_cover') return json(route, { bounds: BOUNDS, summary: LAND_COVER });
        if (seen.runs.at(-1)?.op.kind === 'bandmath') {
          return json(route, { bounds: BOUNDS, summary: { kind: 'values', bands: [{ lowest: -1, mean: 0.42, highest: 1 }] } });
        }
        const areas = [{ value: 0, name: 'hidden', square_metres: 50_000 }, { value: 1, name: 'visible', square_metres: 9_000 }];
        return json(route, { bounds: BOUNDS, summary: { kind: 'classes', areas, other_square_metres: 0 } });
      }
      if (path === '/assets/result/raster.tif') return route.fulfill({ contentType: 'image/tiff', body: 'II*' });
      if (path === '/assets/result/documents/summary.json') {
        return json(route, { kind: 'features', count: 1, length_metres: 10_900, cost: null, walking_seconds: null });
      }
      if (path === '/assets/result/documents/doc.geojson') {
        return searchParams.get('tile_key') === TILE_KEY ? json(route, LINES) : json(route, {}, 404);
      }
      if (path.startsWith('/assets/result/imagery/')) {
        seen.tiles.push(searchParams.get('tile_key'));
        seen.colors.push(searchParams.get('colors'));
        return route.fulfill({ contentType: 'image/png', body: TILE });
      }
      return json(route, []);
    },
  );
  return seen;
}

async function openRasterTools(page) {
  const seen = await routeServices(page);
  await page.addInitScript(() => {
    localStorage.setItem('viewtopia-first-run', 'dismissed');
    localStorage.setItem('viewtopia-tour-done', '1');
    const token = `header.${btoa(JSON.stringify({ sub: 'ada' }))}.signature`;
    localStorage.setItem('viewtopia_auth', JSON.stringify({ user: { name: 'ada' }, token }));
  });
  await page.goto('/');
  await page.waitForFunction(() => !!window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: BOOT_TIMEOUT });
  await openTool(page, 'Analysis', 'Raster tools');
  return { seen, panel: page.getByTestId('raster-tools-panel') };
}

async function chooseTool(page, panel, search, title) {
  await panel.getByRole('combobox', { name: 'Tool' }).fill(search);
  await page.getByRole('option', { name: title, exact: true }).click();
}

test('a raster is uploaded, a tool runs on it, and the result is drawn and downloaded', async ({ page }) => {
  allowConsoleError(page, /Failed to load resource.*400.*\/raster-ops/);
  const { seen, panel } = await openRasterTools(page);
  await panel.locator('input[type="file"]').last().setInputFiles({ name: 'dem.tif', mimeType: 'image/tiff', buffer: Buffer.from('II*') });
  await expect(panel.getByRole('combobox', { name: 'Raster' })).toHaveValue('dem.tif');
  expect(seen.uploads[0]).toMatch(/name="asset_type"\s+imagery/);

  await chooseTool(page, panel, 'an observer sees', 'Visible ground');
  await panel.getByRole('textbox', { name: /^How far/ }).fill('3000');
  await expect(panel.getByTestId('raster-tools-missing')).toHaveText('Pick on the map: Observer');
  await page.waitForFunction(() => window.__viewtopiaMap.getZoom() > 8 && !window.__viewtopiaMap.isMoving());
  await panel.getByRole('button', { name: 'Observer: pick on the map' }).click();
  const canvas = await page.locator('#maplibre-container canvas.maplibregl-canvas').boundingBox();
  await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
  await expect(panel.getByText(/^46\.6\d+, 7\.6\d+$/)).toBeVisible();
  await expect(page.locator('.maplibregl-marker[title="Observer"]')).toBeVisible();

  await panel.getByRole('button', { name: 'Run' }).click();
  await expect(panel.getByRole('alert')).toHaveText(REASON);
  await panel.getByRole('button', { name: 'Use cells of 0.49 m' }).click();
  await panel.getByRole('button', { name: 'Run' }).click();
  await expect(panel.getByTestId('raster-tools-summary')).toContainText('hidden5.00 ha');
  expect(seen.runs[1]).toMatchObject({ input: { asset: 'dem' }, op: { kind: 'viewshed', radius: 3000, height: 2 }, cell_size: 0.49 });

  await expect.poll(() => seen.tiles.length).toBeGreaterThan(0);
  const download = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Download GeoTIFF' }).click();
  expect((await download).suggestedFilename()).toBe('Visible ground of dem.tif.tif');

  const layerSwitch = page.getByTestId('listed-layer-row').locator('.mantine-Switch-track');
  const drawnVisibility = () =>
    page.evaluate(() => {
      const map = window.__viewtopiaMap;
      const layer = map.getStyle().layers.find(({ id }) => id.startsWith('ogc-layer-'));
      return map.getLayoutProperty(layer.id, 'visibility');
    });
  await layerSwitch.click();
  await expect.poll(drawnVisibility).toBe('none');
  await layerSwitch.click();
  await expect.poll(drawnVisibility).toBe('visible');

  await page.getByRole('button', { name: 'Basemap & renderer' }).click();
  await page.locator('input[value="MapLibre"]').click();
  seen.tiles.length = 0;
  await page.getByRole('option', { name: 'CesiumJS', exact: true }).click();
  await expect.poll(() => seen.tiles.length, { timeout: BOOT_TIMEOUT }).toBeGreaterThan(0);
  expect(new Set(seen.tiles)).toEqual(new Set([TILE_KEY]));
  const placesOnGlobe = () =>
    page.evaluate(() => window.__viewtopiaViewer.entities.values.filter(({ name }) => name === 'Observer').length);
  await expect.poll(placesOnGlobe).toBe(1);
});

test('contours of the terrain in view are drawn as lines', async ({ page }) => {
  const { seen, panel } = await openRasterTools(page);
  await panel.getByRole('combobox', { name: 'Raster' }).click();
  await page.getByRole('option', { name: 'Terrain of this server' }).click();
  await chooseTool(page, panel, 'contour', 'Contour lines');
  await panel.getByRole('textbox', { name: /^Height between two lines/ }).fill('100');
  await panel.getByRole('button', { name: 'Run' }).click();
  await expect(panel.getByTestId('raster-tools-summary')).toHaveText('1 feature, length 10.9 km');
  expect(seen.runs[0]).toMatchObject({ input: 'terrain', op: { kind: 'contours', interval: 100 } });
  expect(seen.runs[0].region).toHaveLength(4);
  const drawnFeatures = () =>
    page.evaluate(() => {
      const map = window.__viewtopiaMap;
      const layers = map.getStyle().layers.map(({ id }) => id).filter((id) => id.startsWith('agent-layer-'));
      return layers.length === 0 ? 0 : map.queryRenderedFeatures({ layers }).length;
    });
  await expect.poll(drawnFeatures).toBeGreaterThan(0);
  await expect(page.getByRole('switch', { name: 'Show Contour lines of terrain' })).toBeChecked();
});

test('two surveys are compared and cut and fill are listed', async ({ page }) => {
  const { seen, panel } = await openRasterTools(page);
  await panel.locator('input[type="file"]').last().setInputFiles({ name: 'dem.tif', mimeType: 'image/tiff', buffer: Buffer.from('II*') });
  await expect(panel.getByRole('combobox', { name: 'Raster', exact: true })).toHaveValue('dem.tif');
  await chooseTool(page, panel, 'cut, fill', 'Change between two surveys');
  await panel.getByRole('combobox', { name: 'Earlier heights', exact: true }).click();
  await page.getByRole('option', { name: 'survey-2020.tif' }).click();
  await panel.getByRole('textbox', { name: /^Error limit/ }).fill('0.1');
  await panel.getByRole('button', { name: 'Run' }).click();
  await expect(panel.getByTestId('raster-tools-summary')).toContainText('Net, fill minus cut60 m³');
  expect(seen.runs[0]).toMatchObject({
    input: { asset: 'dem' },
    op: { kind: 'height_change', earlier: 'survey', error_limit: 0.1 },
  });
  await expect.poll(() => seen.tiles.length).toBeGreaterThan(0);
});

test('land cover is mapped from drawn points with a class', async ({ page }) => {
  const { seen, panel } = await openRasterTools(page);
  await page.evaluate(() => window.__viewtopiaMap.jumpTo({ center: [7.65, 46.65], zoom: 11 }));
  await page.keyboard.press('Escape');
  await openTool(page, 'Actions', 'Draw');
  const canvas = await page.locator('#maplibre-container canvas.maplibregl-canvas').boundingBox();
  for (const offset of [-60, 60]) {
    await page.locator(PANEL).getByText('Point', { exact: true }).click();
    await page.mouse.click(canvas.x + canvas.width / 2 + offset, canvas.y + canvas.height / 2);
  }
  await page.keyboard.press('Escape');
  await openTool(page, 'Analysis', 'Raster tools');
  await panel.getByRole('combobox', { name: 'Raster', exact: true }).click();
  await page.getByRole('option', { name: 'survey-2020.tif' }).click();
  await chooseTool(page, panel, 'land cover from', 'Land cover from examples');
  await panel.getByRole('combobox', { name: 'Examples and the column with their class' }).click();
  await page.getByRole('option', { name: 'Drawn features (2)' }).click();
  await panel.getByRole('combobox', { name: 'Class of place 1' }).fill('forest');
  await panel.getByRole('combobox', { name: 'Class of place 2' }).fill('water');
  await panel.getByRole('button', { name: 'Run' }).click();
  await expect(panel.getByTestId('raster-tools-summary')).toContainText('forest5.00 ha');
  const { examples } = seen.runs[0].op;
  expect(examples.map((of) => [of.class, of.geometry.type])).toEqual([['forest', 'Point'], ['water', 'Point']]);
  await page.getByRole('tab', { name: 'Legend' }).click();
  await expect(page.getByTestId('legend-panel')).toContainText('water');
});

test('a raster of a web address gets an index, drawn in chosen colours', async ({ page }) => {
  await page.route('https://example.com/scene.tif', (route) =>
    route.fulfill({ contentType: 'image/tiff', headers: { 'access-control-allow-origin': '*' }, body: 'II*' }),
  );
  const { seen, panel } = await openRasterTools(page);
  await panel.getByRole('textbox', { name: 'Or from a web address' }).fill('https://example.com/scene.tif');
  await panel.getByRole('button', { name: 'Load', exact: true }).click();
  await expect(panel.getByRole('combobox', { name: 'Raster' })).toHaveValue('dem.tif');
  expect(seen.uploads[0]).toContain('scene.tif');

  await chooseTool(page, panel, 'band math', 'Band math');
  await panel.getByRole('combobox', { name: 'Formula of an index' }).click();
  await page.getByRole('option', { name: 'Vegetation (NDVI)' }).click();
  await panel.getByRole('button', { name: 'Run' }).click();
  await expect(panel.getByTestId('raster-tools-summary')).toContainText('0.42');
  expect(seen.runs[0].op).toEqual({ kind: 'bandmath', expr: '(b3 - b2) / (b3 + b2)' });

  await panel.getByRole('combobox', { name: 'Colours' }).click();
  await page.getByRole('option', { name: 'rdylgn' }).click();
  await expect.poll(() => seen.colors).toContain('d73027,fdae61,ffffbf,a6d96a,1a9850');
});

test('Solar in the menu opens the tool on the terrain', async ({ page }) => {
  const { seen, panel } = await openRasterTools(page);
  await openTool(page, 'Simulate', 'Solar');
  await expect(panel.getByRole('combobox', { name: 'Tool' })).toHaveValue('Sun on the ground');
  await panel.getByRole('button', { name: 'Run' }).click();
  await expect(panel.getByTestId('raster-tools-summary')).toBeVisible();
  expect(seen.runs[0]).toMatchObject({ input: 'terrain', op: { kind: 'solar_energy' } });
});
