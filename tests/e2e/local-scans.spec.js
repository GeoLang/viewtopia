import { CORNER } from '../lasFile';
import { allowConsoleError, expect, test } from './console-guard';
import { openMap } from './local-ifc-helpers';
import { clickRoof, dropScan, expectRoofPoint, heightOfScan, MIDDLE_ABOVE_GROUND } from './local-scan-helpers';
import { openMapCardTab, openTool } from './panel-helpers';
import { serveHeights } from './terrain-heights';

const { epsgCode } = CORNER;
const TERRAIN_HEIGHT = 520;
const METRES_FROM_ELLIPSOID_TO_SEA_LEVEL = 45.6;

const expectScanAt = (page, height) =>
  expect.poll(async () => Math.abs((await heightOfScan(page)) - height), { timeout: 60000 }).toBeLessThan(1);

test('a dropped scan is drawn, read by a click, hidden and removed', async ({ page }) => {
  const readers = [];
  page.on('request', (request) => request.url().endsWith('.wasm') && readers.push(request.url()));
  await openMap(page);
  expect(readers).toEqual([]);
  await dropScan(page, 'roof.las', { epsgCode });

  const panel = page.getByTestId('local-scan-panel');
  await expect(panel).toContainText('6,400 points', { timeout: 60000 });
  expect(readers.filter((url) => url.includes('tiletopia_scan_wasm'))).toHaveLength(1);
  await expectScanAt(page, MIDDLE_ABOVE_GROUND);
  await clickRoof(page);
  await expectRoofPoint(page);

  await openMapCardTab(page, 'Layers');
  const row = page.getByTestId('tiles3d-layer-row');
  await expect(row).toContainText('Local scan');
  await row.getByRole('switch', { name: 'Show roof.las' }).click({ force: true });
  await expect.poll(() => heightOfScan(page)).toBeNull();
  await row.click();
  await expect(row.getByRole('button', { name: 'Zoom to' })).toBeVisible();
  await row.getByRole('button', { name: 'Remove' }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Undo/ })).toBeVisible();
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  await expect(row).toHaveCount(0);
});

test('a scan stands on the terrain and is still read by a click', async ({ page }) => {
  await serveHeights(page, () => TERRAIN_HEIGHT);
  await openMap(page);
  allowConsoleError(page, /Failed to load resource.*\/tiles\//);
  await page.route('**/tiles/v1/terrain/**', (route) => route.fulfill({ status: 404, body: '' }));
  await dropScan(page, 'roof.las', { epsgCode });
  await expectScanAt(page, MIDDLE_ABOVE_GROUND);

  await openTool(page, 'Data', 'Terrain');
  await page.getByRole('button', { name: 'Enable Terrain' }).click();
  const onTerrain = TERRAIN_HEIGHT + METRES_FROM_ELLIPSOID_TO_SEA_LEVEL + MIDDLE_ABOVE_GROUND;
  await expectScanAt(page, onTerrain);

  await openMapCardTab(page, 'Layers');
  const row = page.getByTestId('tiles3d-layer-row');
  await row.click();
  await row.getByRole('button', { name: 'Colours and points' }).click();
  await clickRoof(page);
  await expectRoofPoint(page);

  await dropScan(page, 'second.las', { epsgCode });
  await expect(page.getByTestId('tiles3d-layer-row')).toHaveCount(2, { timeout: 60000 });
  await row.first().getByRole('button', { name: 'Remove' }).click();
  await expectScanAt(page, onTerrain);
});

test('a scan without a coordinate system is placed by a click on the map', async ({ page }) => {
  await openMap(page);
  await dropScan(page, 'somewhere.las');

  const place = page.getByTestId('scan-place-panel');
  await expect(place).toBeVisible({ timeout: 60000 });
  await expect(page.getByTestId('window-drop-overlay')).toHaveCount(0);
  const middle = await page.evaluate(() => {
    const { scene, camera, canvas } = window.__viewtopiaViewer;
    const radians = Math.PI / 180;
    const munich = { longitude: 11.58 * radians, latitude: 48.14 * radians, height: 200000 };
    camera.cancelFlight();
    camera.setView({ destination: scene.globe.ellipsoid.cartographicToCartesian(munich) });
    scene.render();
    const { left, top } = canvas.getBoundingClientRect();
    return { x: canvas.clientWidth / 2 + left, y: canvas.clientHeight / 2 + top };
  });
  await page.waitForFunction(() => window.__viewtopiaViewer.scene.globe.tilesLoaded, null, { timeout: 60000 });
  await page.mouse.click(middle.x, middle.y);
  await expect(place.getByRole('radio').first()).toBeChecked();
  await expect(place).toContainText('UTM zone 32N');
  await place.getByRole('button', { name: 'Place the scan here' }).click();

  await expect(place).toHaveCount(0, { timeout: 30000 });
  await expectScanAt(page, MIDDLE_ABOVE_GROUND);
  await clickRoof(page);
  await expectRoofPoint(page);
});
