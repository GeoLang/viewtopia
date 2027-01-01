import { test, expect } from './console-guard';
import { openTool } from './panel-helpers';
import { serveEmptyServices } from './terrain-heights';

const framesIn = (page, milliseconds) =>
  page.evaluate(async (wait) => {
    const { scene } = window.__viewtopiaViewer;
    let frames = 0;
    const stop = scene.postRender.addEventListener(() => {
      frames += 1;
    });
    await new Promise((resolve) => setTimeout(resolve, wait));
    stop();
    return frames;
  }, milliseconds);

const expectStill = (page) => expect.poll(() => framesIn(page, 2000), { timeout: 60000 }).toBe(0);

const pictureOf = (page) => page.evaluate(() => window.__viewtopiaViewer.canvas.toDataURL());

const expectFinished = async (page) => {
  await expectStill(page);
  const still = await pictureOf(page);
  await page.evaluate(() => {
    for (let frame = 0; frame < 10; frame += 1) window.__viewtopiaViewer.render();
  });
  expect((await pictureOf(page)) === still, 'more frames change nothing').toBe(true);
};

test('a globe that nobody moves is not drawn again, and a change is drawn', async ({ page }) => {
  await serveEmptyServices(page);
  await page.addInitScript(() => localStorage.setItem('viewtopia-first-run', 'dismissed'));
  await page.goto('/');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
  await openTool(page, 'Analysis', 'Underground');
  await page.getByRole('switch', { name: 'See-through ground' }).click({ force: true });
  await page.waitForFunction(() => !!window.__viewtopiaViewer, null, { timeout: 60000 });
  await page.evaluate(() => {
    // cesium draws until every map tile is there, which takes over a minute in software at full size
    window.__viewtopiaViewer.resolutionScale = 0.25;
  });
  await expectStill(page);

  const framesAfter = async (change) => {
    const frames = framesIn(page, 3000);
    await change();
    return frames;
  };
  expect(
    await framesAfter(() => page.getByRole('switch', { name: 'See-through ground' }).click({ force: true })),
  ).toBeGreaterThan(0);
  await expectFinished(page);

  for (const look of ['point', 'label', 'icon', 'area']) {
    const before = await pictureOf(page);
    await page.evaluate((added) => {
      const { camera, entities } = window.__viewtopiaViewer;
      const { longitude, latitude, height } = camera.positionCartographic;
      const { ellipsoid } = window.__viewtopiaViewer.scene;
      const around = height / 1e7;
      const at = (east, north) =>
        ellipsoid.cartographicToCartesian({ longitude: longitude + east * around, latitude: latitude + north * around, height: 0 });
      const square = document.createElement('canvas');
      square.width = 32;
      square.height = 32;
      square.getContext('2d').fillRect(0, 0, 32, 32);
      const graphics = {
        point: { position: at(0, 0), point: { pixelSize: 20 } },
        label: { position: at(0, 0), label: { text: 'Main station' } },
        icon: { position: at(0, 0), billboard: { image: square.toDataURL() } },
        area: { polygon: { hierarchy: [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)] } },
      };
      entities.removeAll();
      entities.add(graphics[added]);
    }, look);
    await expect.poll(() => pictureOf(page), { message: look, timeout: 30000 }).not.toBe(before);
    await expectFinished(page);
  }
});
