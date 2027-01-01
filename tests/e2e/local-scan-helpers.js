import { expect } from '@playwright/test';
import { CORNER, lasFile, ROOF_HEIGHT } from '../lasFile';

export async function dropScan(page, name, options) {
  const drop = await page.evaluateHandle(
    ([fileName, base64]) => {
      const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
      const transfer = new DataTransfer();
      transfer.items.add(new File([bytes], fileName));
      return transfer;
    },
    [name, lasFile(options).toString('base64')],
  );
  for (const type of ['dragenter', 'drop']) await page.dispatchEvent('body', type, { dataTransfer: drop });
}

export async function clickRoof(page) {
  await page.waitForFunction(() => window.__viewtopiaViewer.scene.tweens.length === 0, null, { timeout: 60000 });
  await expect(page.getByTestId('window-drop-overlay')).toHaveCount(0);
  const pointUnderMiddle = () =>
    page.evaluate(() => {
      const { scene, camera, canvas } = window.__viewtopiaViewer;
      const primitives = Array.from({ length: scene.primitives.length }, (_, index) => scene.primitives.get(index));
      const scan = primitives.find(({ root, show }) => root && show);
      if (!scan) return null;
      const place = scene.globe.ellipsoid.cartesianToCartographic(scan.boundingSphere.center);
      place.height += 120;
      camera.setView({ destination: scene.globe.ellipsoid.cartographicToCartesian(place) });
      scene.render();
      const middle = { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 };
      if (scene.pick(middle, 11, 11)?.primitive !== scan) return null;
      const { left, top } = canvas.getBoundingClientRect();
      return { x: middle.x + left, y: middle.y + top };
    });
  await expect.poll(pointUnderMiddle, { timeout: 60000 }).not.toBeNull();
  const { x, y } = await pointUnderMiddle();
  await page.mouse.click(x, y);
}

export async function expectRoofPoint(page) {
  const point = page.getByTestId('scan-point');
  await expect(point).toContainText(`Height${ROOF_HEIGHT.toFixed(2)} m`, { timeout: 30000 });
  await expect(point).toContainText('ClassBuilding');
  await expect(point).toContainText('Intensity900');
}

export const heightOfScan = (page) =>
  page.evaluate(() => {
    const { scene } = window.__viewtopiaViewer;
    const primitives = Array.from({ length: scene.primitives.length }, (_, index) => scene.primitives.get(index));
    const scan = primitives.find(({ root, show }) => root && show);
    return scan ? scene.globe.ellipsoid.cartesianToCartographic(scan.boundingSphere.center).height : null;
  });

export const MIDDLE_ABOVE_GROUND = (ROOF_HEIGHT - CORNER.height) / 2;

const ROOF_SAMPLE_PIXELS = 40;
// the scan reader keeps 5 to 6 bits of each colour
const COLOR_TOLERANCE = 6;

const colorsOfRoof = (page) =>
  page.evaluate((side) => {
    const { scene, canvas } = window.__viewtopiaViewer;
    scene.render();
    const copy = document.createElement('canvas');
    [copy.width, copy.height] = [canvas.width, canvas.height];
    const context = copy.getContext('2d');
    context.drawImage(canvas, 0, 0);
    // the mark of a read point covers the middle
    const { data } = context.getImageData(canvas.width / 2 + 10, canvas.height / 2 + 10, side, side);
    return Array.from({ length: data.length / 4 }, (_, index) => [...data.slice(4 * index, 4 * index + 3)]);
  }, ROOF_SAMPLE_PIXELS);

export const expectRoofColor = (page, color) =>
  expect
    .poll(
      async () =>
        (await colorsOfRoof(page)).some((drawn) =>
          drawn.every((value, channel) => Math.abs(value - color[channel]) <= COLOR_TOLERANCE),
        ),
      { message: `the roof has the colour ${color}`, timeout: 30000 },
    )
    .toBe(true);
