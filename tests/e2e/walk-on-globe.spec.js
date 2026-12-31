import { test, expect } from './console-guard';
import { openTool } from './panel-helpers';
import { serveEmptyServices } from './terrain-heights';

const EYE_HEIGHT = 1.6;

const camera = (page) =>
  page.evaluate(() => {
    const { camera, scene } = window.__viewtopiaViewer;
    const { longitude, latitude, height } = camera.positionCartographic;
    return {
      longitude,
      latitude,
      height,
      heading: camera.heading,
      pitch: camera.pitch,
      groundHeight: scene.globe.getHeight(camera.positionCartographic),
      canRotate: scene.screenSpaceCameraController.enableRotate,
    };
  });

const eyeHeight = async (page) => {
  const { height, groundHeight } = await camera(page);
  return height - groundHeight;
};

test('a person walks on the globe from another renderer, and Escape returns to the view from before', async ({ page }) => {
  await serveEmptyServices(page);
  await page.addInitScript(() => localStorage.setItem('viewtopia-first-run', 'dismissed'));
  await page.goto('/');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });

  await openTool(page, 'Tools', 'Walk');
  await expect(page.getByTestId('walk-hint')).toHaveText('Click where you want to stand. Escape leaves.');
  await page.waitForFunction(() => !!window.__viewtopiaViewer, null, { timeout: 60000 });
  await page.evaluate(() => {
    const viewer = window.__viewtopiaViewer;
    viewer.resolutionScale = 0.5;
    viewer.scene.requestRenderMode = true;
    viewer.camera.setView({
      destination: viewer.scene.globe.ellipsoid.cartographicToCartesian({ longitude: 0.13, latitude: 0.76, height: 900 }),
      orientation: { heading: 0, pitch: -1, roll: 0 },
    });
  });
  const before = await camera(page);

  const map = await page.locator('#cesium-container').boundingBox();
  const middle = { x: map.x + map.width / 2, y: map.y + map.height / 2 };
  await expect(async () => {
    await page.mouse.click(middle.x, middle.y);
    await expect(page.getByTestId('walk-hint')).toContainText('W A S D or the arrow keys walk', { timeout: 2000 });
  }).toPass({ timeout: 60000 });
  // finer terrain loads after the click, and walking corrects the height twice a second
  await expect.poll(() => eyeHeight(page), { timeout: 30000 }).toBeCloseTo(EYE_HEIGHT, 1);
  const standing = await camera(page);
  expect(standing.pitch).toBeCloseTo(0, 5);
  expect(standing.canRotate).toBe(false);

  await page.keyboard.down('w');
  await expect.poll(async () => (await camera(page)).latitude, { timeout: 30000 }).toBeGreaterThan(standing.latitude);
  await page.keyboard.up('w');
  await expect.poll(() => eyeHeight(page), { timeout: 30000 }).toBeCloseTo(EYE_HEIGHT, 1);

  await page.mouse.move(middle.x, middle.y);
  await page.mouse.down();
  await page.mouse.move(middle.x + 150, middle.y, { steps: 3 });
  await page.mouse.up();
  await expect.poll(async () => (await camera(page)).heading, { timeout: 30000 }).toBeCloseTo(0.45, 1);

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('walk-badge')).toHaveCount(0);
  const after = await camera(page);
  for (const part of ['longitude', 'latitude', 'height', 'heading', 'pitch']) {
    expect(after[part], part).toBeCloseTo(before[part], 5);
  }
  expect(after.canRotate).toBe(true);
});
