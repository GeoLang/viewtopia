import { readFileSync } from 'node:fs';
import { expect } from '@playwright/test';
import { serveEmptyServices } from './terrain-heights';

export const WITH_COORDINATES = 'rooms-lshape-2020.ifc';
export const WITHOUT_COORDINATES = 'twin_boxes.ifc';

export async function openMap(page) {
  await serveEmptyServices(page);
  await page.addInitScript(() => localStorage.setItem('viewtopia-first-run', 'dismissed'));
  await page.goto('/');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
}

export const ifcText = (name) => readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8');

export async function dropIfc(page, name) {
  const drop = await page.evaluateHandle(
    ([fileName, text]) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([text], fileName, { lastModified: 0 }));
      return transfer;
    },
    [name, ifcText(name)],
  );
  for (const type of ['dragenter', 'drop']) await page.dispatchEvent('body', type, { dataTransfer: drop });
}

export const modelOnGlobe = (page) =>
  page.evaluate(() => {
    const { scene } = window.__viewtopiaViewer;
    const primitives = Array.from({ length: scene.primitives.length }, (_, index) => scene.primitives.get(index));
    const models = primitives.filter(({ root, show }) => root && show);
    if (models.length !== 1) return `${models.length} models`;
    const { longitude, latitude, height } = scene.globe.ellipsoid.cartesianToCartographic(models[0].boundingSphere.center);
    const degrees = (radians) => ((radians * 180) / Math.PI).toFixed(5);
    return `${degrees(longitude)}, ${degrees(latitude)}, ${height.toFixed(1)} m`;
  });

export const expectModelAt = (page, place) => expect.poll(() => modelOnGlobe(page), { timeout: 60000 }).toBe(place);

export async function clickPlace(page) {
  const clicked = await page.evaluate(() => {
    const { scene, camera, canvas } = window.__viewtopiaViewer;
    const { ellipsoid } = scene.globe;
    const radians = Math.PI / 180;
    camera.cancelFlight();
    camera.setView({
      destination: ellipsoid.cartographicToCartesian({ longitude: 11.5 * radians, latitude: 48.1 * radians, height: 400 }),
    });
    scene.render();
    const { left, top } = canvas.getBoundingClientRect();
    const pixel = { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 };
    return { x: pixel.x + left, y: pixel.y + top };
  });
  await page.waitForFunction(() => window.__viewtopiaViewer.scene.globe.tilesLoaded, null, { timeout: 60000 });
  await expect(page.getByTestId('window-drop-overlay')).toHaveCount(0);
  await page.mouse.click(clicked.x, clicked.y);
}

export async function clickElement(page) {
  await page.waitForFunction(() => window.__viewtopiaViewer.scene.tweens.length === 0, null, { timeout: 60000 });
  const onElement = () =>
    page.evaluate(() => {
      const { scene, canvas } = window.__viewtopiaViewer;
      scene.render();
      const { left, top } = canvas.getBoundingClientRect();
      for (let y = 80; y < canvas.clientHeight - 80; y += 25) {
        for (let x = 330; x < canvas.clientWidth - 400; x += 25) {
          if (scene.pick({ x, y })?.getProperty?.('asset_id')) return { x: x + left, y: y + top };
        }
      }
      return null;
    });
  await expect.poll(onElement, { timeout: 60000 }).not.toBeNull();
  const { x, y } = await onElement();
  await page.mouse.click(x, y);
}

export const savedHeight = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const opening = indexedDB.open('viewtopia-ifc-page');
        opening.onerror = () => reject(opening.error);
        opening.onsuccess = () => {
          const reading = opening.result.transaction('models').objectStore('models').getAll();
          reading.onsuccess = () => {
            opening.result.close();
            resolve(reading.result[0].placement?.height);
          };
        };
      }),
  );
