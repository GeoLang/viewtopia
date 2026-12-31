import { allowConsoleError, expect, test } from './console-guard';
import { openTool } from './panel-helpers';
import { serveHeights } from './terrain-heights';

const SERVICE_PATH = /^\/(agent|agora|api|tiles|speech|martin|ogc|plumb)\//;
const PLACE = { longitude: 7.7, latitude: 46 };
const METERS_FROM_ELLIPSOID_TO_SEA_LEVEL = 52.5;
const heightAt = (longitude, latitude) => 2000 + (longitude - 7.7) * 10 + (latitude - 46) * 5;

async function openWithoutServices(page, renderer) {
  allowConsoleError(page, /Failed to load resource.*\/(agent|agora|api|tiles|speech)\//);
  await page.route(
    (url) => SERVICE_PATH.test(url.pathname),
    (route) => route.fulfill({ status: 404, contentType: 'text/html', body: '<h1>404</h1>' }),
  );
  await page.addInitScript((rendererName) => {
    localStorage.setItem('viewtopia-first-run', 'dismissed');
    localStorage.setItem('viewtopia-tour-done', '1');
    localStorage.setItem(
      'viewtopia-app',
      JSON.stringify({ state: { basemap: 'dark', renderer: rendererName }, version: 0 }),
    );
  }, renderer);
  await page.goto('/');
}

async function enableTerrain(page) {
  await openTool(page, 'Data', 'Terrain');
  await page.getByRole('button', { name: 'Enable Terrain' }).click();
  await expect(page.getByTestId('terrain-status')).toHaveText('Public terrain tiles enabled');
  await expect(page.getByTestId('platform-terrain-problem')).toContainText('answered HTTP 404');
}

test('MapLibre has relief and its credit without any server of ours', async ({ page }) => {
  await serveHeights(page, heightAt);
  await openWithoutServices(page, 'maplibre');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
  await page.evaluate(({ longitude, latitude }) => {
    window.__viewtopiaMap.jumpTo({ center: [longitude, latitude], zoom: 12, pitch: 60 });
  }, PLACE);

  await enableTerrain(page);

  await expect
    .poll(
      () =>
        page.evaluate(({ longitude, latitude }) => {
          const map = window.__viewtopiaMap;
          return map.queryTerrainElevation([longitude, latitude]);
        }, PLACE),
      { timeout: 60000 },
    )
    .toBeGreaterThan(1990);
  await expect(page.locator('.maplibregl-ctrl-attrib')).toContainText('Terrain: Mapzen');
});

test('the globe has relief above the ellipsoid and its credit without any server of ours', async ({ page }) => {
  await serveHeights(page, heightAt);
  await openWithoutServices(page, 'cesium');
  await page.waitForFunction(() => !!window.__viewtopiaViewer, null, { timeout: 60000 });
  const placeOnGlobe = { longitude: (PLACE.longitude * Math.PI) / 180, latitude: (PLACE.latitude * Math.PI) / 180 };
  await page.evaluate((place) => {
    const viewer = window.__viewtopiaViewer;
    viewer.resolutionScale = 0.5;
    viewer.camera.setView({
      destination: viewer.scene.globe.ellipsoid.cartographicToCartesian({ ...place, height: 12000 }),
    });
  }, placeOnGlobe);

  await enableTerrain(page);

  await expect
    .poll(
      () =>
        page.evaluate(
          (place) => Math.abs(window.__viewtopiaViewer.scene.globe.getHeight({ ...place, height: 0 })),
          placeOnGlobe,
        ),
      { timeout: 60000 },
    )
    .toBeGreaterThan(2000 + METERS_FROM_ELLIPSOID_TO_SEA_LEVEL - 5);
  await expect(page.locator('.cesium-widget-credits')).toContainText('Terrain: Mapzen');
});

test('a tile that does not load is shown instead of a green status', async ({ page }) => {
  await page.route('https://s3.amazonaws.com/elevation-tiles-prod/**', (route) =>
    route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } }),
  );
  allowConsoleError(page, /Failed to load resource.*elevation-tiles-prod/);
  await openWithoutServices(page, 'maplibre');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });

  await openTool(page, 'Data', 'Terrain');
  await page.getByRole('button', { name: 'Enable Terrain' }).click();

  await expect(page.getByTestId('terrain-status')).toContainText('Terrain tiles did not load', { timeout: 30000 });
});
