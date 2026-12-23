import { test, expect } from './console-guard';
import { openApp } from './panel-helpers';

const NOTICE = 'This browser cannot show the 3D map';

test('an empty copy of a WebGL canvas shows a way to the 2D map', async ({ page }) => {
  await page.addInitScript(() => {
    const drawImage = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (source, ...rest) {
      const isProbe = source instanceof HTMLCanvasElement && source.width === 1;
      if (!isProbe) drawImage.call(this, source, ...rest);
    };
  });
  await openApp(page);
  await expect(page.getByText(NOTICE)).toBeVisible();
  await page.getByRole('button', { name: 'Open the 2D map' }).click();
  await page.waitForFunction(() => window.__viewtopiaLeaflet);
  await expect(page.getByText(NOTICE)).not.toBeVisible();
});

test('a browser that draws WebGL has no notice', async ({ page }) => {
  await openApp(page);
  await expect(page.locator('#cesium-container canvas').first()).toBeVisible();
  await expect(page.getByText(NOTICE)).not.toBeVisible();
});
