import { readFileSync } from 'node:fs';
import { test, expect } from './console-guard';
import { openTool, PANEL } from './panel-helpers';

const BOOT_TIMEOUT = 60_000;
const DEM = '6f1c2a7e-3b4d-4e5f-8a9b-0c1d2e3f4a5b';
const TILE_KEY = 'a'.repeat(32);
const TILE = readFileSync(new URL('fixtures/assets_orthophoto.png', import.meta.url));
const PLACE = { lng: 7.65, lat: 46.65 };

const json = (route, body) =>
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

const well = (name, coordinates) => ({
  type: 'Feature',
  properties: { well: name },
  geometry: { type: 'Point', coordinates },
});
const parcel = (name, west) => ({
  type: 'Feature',
  properties: { parcel: name },
  geometry: {
    type: 'Polygon',
    coordinates: [[[west, 46.6], [west + 0.02, 46.6], [west + 0.02, 46.62], [west, 46.62], [west, 46.6]]],
  },
});

async function routeServices(page) {
  const seen = { points: [], statistics: [] };
  await page.route(
    (url) => /^\/(agora|agent|tiles|api)\//.test(url.pathname),
    (route, request) => {
      const { pathname } = new URL(request.url());
      const path = pathname.replace('/tiles/v1', '');
      if (pathname.endsWith('/health')) return json(route, { status: 'stubbed' });
      if (pathname === '/agent/models') return json(route, { active: null, profiles: [] });
      if (pathname === '/agent/sessions/new') return json(route, { id: 's-1', name: 'Session 1' });
      if (path === '/assets') {
        return json(route, [{ id: DEM, name: 'dem.tif', asset_type: 'imagery', status: 'ready', tile_key: TILE_KEY }]);
      }
      if (path === '/raster-values') {
        const body = request.postDataJSON();
        seen.points.push(body);
        const isTerrain = body.raster === 'terrain';
        return json(route, {
          bands: isTerrain ? [1] : [1, 2, 3],
          // the second place of a table is outside the raster
          values: body.points.map((_, index) => (index === 1 ? null : isTerrain ? [812.5] : [10 + index, 30, 20])),
        });
      }
      if (path === '/raster-statistics') {
        const body = request.postDataJSON();
        seen.statistics.push(body);
        return json(route, {
          bands: [1],
          polygons: body.polygons.map((_, index) => [{ mean: 100 + index, minimum: 90, maximum: 120 }]),
        });
      }
      if (path.includes('/imagery/')) return route.fulfill({ contentType: 'image/png', body: TILE });
      return json(route, []);
    },
  );
  return seen;
}

async function openSignedIn(page) {
  const seen = await routeServices(page);
  await page.addInitScript(() => {
    localStorage.setItem('viewtopia-first-run', 'dismissed');
    localStorage.setItem('viewtopia-tour-done', '1');
    const token = `header.${btoa(JSON.stringify({ sub: 'ada' }))}.signature`;
    localStorage.setItem('viewtopia_auth', JSON.stringify({ user: { name: 'ada' }, token }));
  });
  await page.goto('/');
  await page.waitForFunction(() => !!window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: BOOT_TIMEOUT });
  return seen;
}

async function openTableOf(page, name, features) {
  await openTool(page, 'Data', 'Data Sources');
  const sources = page.locator(PANEL).filter({ hasText: 'Data Sources' });
  await sources.getByRole('tab', { name: 'Files' }).click();
  await sources.locator('input[type="file"]:not([webkitdirectory])').setInputFiles({
    name: `${name}.geojson`,
    mimeType: 'application/geo+json',
    buffer: Buffer.from(JSON.stringify({ type: 'FeatureCollection', features })),
  });
  await openTool(page, 'Tools', 'Data Table');
  await page.getByPlaceholder('Select layer…').click();
  await page.getByRole('option', { name: `${name}.geojson (${features.length})`, exact: true }).click();
  await page.getByRole('button', { name: 'Rasters', exact: true }).click();
}

async function pickRasters(page, names) {
  await page.getByRole('combobox', { name: 'Rasters' }).click();
  for (const name of names) await page.getByRole('option', { name, exact: true }).click();
  await page.keyboard.press('Tab');
}

async function downloadedFeatures(page) {
  await page.getByRole('button', { name: 'Download', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('menuitem', { name: 'GeoJSON' }).click();
  return JSON.parse(readFileSync(await (await download).path(), 'utf8')).features.map(({ properties }) => properties);
}

test('points get a column for each band of a raster', async ({ page }) => {
  const seen = await openSignedIn(page);
  const places = [[7.61, 46.61], [7.62, 46.62], [7.63, 46.63]];
  await openTableOf(page, 'wells', places.map((place, index) => well(`W-${index + 1}`, place)));
  await pickRasters(page, ['Terrain of this server', 'dem.tif']);
  await page.getByRole('button', { name: 'Add columns' }).click();
  await expect(page.getByTestId('raster-columns-status')).toContainText('4 columns added');
  await expect(page.getByTestId('raster-columns-status')).toContainText('1 feature has no value');
  expect(seen.points).toEqual([
    { raster: 'terrain', points: places },
    { raster: { asset: DEM }, points: places },
  ]);
  expect(await downloadedFeatures(page)).toEqual([
    { well: 'W-1', terrain: 812.5, dem_b1: 10, dem_b2: 30, dem_b3: 20 },
    { well: 'W-2', terrain: null, dem_b1: null, dem_b2: null, dem_b3: null },
    { well: 'W-3', terrain: 812.5, dem_b1: 12, dem_b2: 30, dem_b3: 20 },
  ]);
});

test('polygons get a column for each statistic', async ({ page }) => {
  const seen = await openSignedIn(page);
  await openTableOf(page, 'parcels', [parcel('P-1', 7.6), parcel('P-2', 7.65)]);
  await pickRasters(page, ['dem.tif']);
  await page.getByRole('button', { name: 'Add columns' }).click();
  await expect(page.getByTestId('raster-columns-status')).toContainText('3 columns added');
  expect(seen.statistics[0]).toMatchObject({ raster: { asset: DEM }, statistics: ['mean', 'minimum', 'maximum'] });
  expect(await downloadedFeatures(page)).toEqual([
    { parcel: 'P-1', dem_mean: 100, dem_min: 90, dem_max: 120 },
    { parcel: 'P-2', dem_mean: 101, dem_min: 90, dem_max: 120 },
  ]);
});

test('a click shows the values of the rasters there, on the flat map and on the globe', async ({ page }) => {
  const seen = await openSignedIn(page);
  await page.evaluate(
    async ({ asset, key }) => {
      const { useOgcLayerStore } = await import('/src/store/ogcLayers.ts');
      const url = `/tiles/v1/assets/${asset}/imagery/{z}/{x}/{y}.png?tile_key=${key}`;
      useOgcLayerStore.getState().putLayer({ id: asset, name: 'dem.tif', type: 'xyz', url });
    },
    { asset: DEM, key: TILE_KEY },
  );
  await page.evaluate((center) => window.__viewtopiaMap.jumpTo({ center, zoom: 11 }), PLACE);
  await page.waitForFunction(() => window.__viewtopiaMap.areTilesLoaded());
  await page.getByRole('button', { name: 'Inspect' }).first().click();

  const expectValuesNear = async ({ lng, lat }, tolerance) => {
    const rows = page.getByTestId('raster-value-row');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('b1 10, b2 30, b3 20');
    await expect(rows.first().getByRole('img', { name: 'Values of the bands of dem.tif' })).toBeVisible();
    await expect(rows.last()).toContainText('812.5');
    const [longitude, latitude] = seen.points.at(-1).points[0];
    expect(Math.abs(longitude - lng)).toBeLessThan(tolerance);
    expect(Math.abs(latitude - lat)).toBeLessThan(tolerance);
  };
  const clickCentre = async (selector) => {
    const box = await page.locator(selector).boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  };
  await clickCentre('#maplibre-container canvas.maplibregl-canvas');
  await expectValuesNear(PLACE, 0.001);

  await page.getByRole('button', { name: 'Basemap & renderer' }).click();
  await page.locator('input[value="MapLibre"]').click();
  await page.getByRole('option', { name: 'CesiumJS', exact: true }).click();
  await page.waitForFunction(() => window.__viewtopiaViewer?.scene.globe.tilesLoaded, null, { timeout: BOOT_TIMEOUT });
  await page.evaluate(({ lng, lat }) => {
    const { camera, scene } = window.__viewtopiaViewer;
    const radians = (degrees) => (degrees * Math.PI) / 180;
    camera.setView({
      destination: scene.globe.ellipsoid.cartographicToCartesian({
        longitude: radians(lng),
        latitude: radians(lat),
        height: 20_000,
      }),
    });
  }, PLACE);
  await page.waitForFunction(() => window.__viewtopiaViewer.scene.globe.tilesLoaded);
  seen.points.length = 0;
  await clickCentre('.cesium-widget canvas');
  await expect.poll(() => seen.points.length, { timeout: BOOT_TIMEOUT }).toBe(2);
  await expectValuesNear(PLACE, 0.001);
});
