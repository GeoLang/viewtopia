import { readFileSync } from 'node:fs';
import { test, expect } from './console-guard';
import { openMapCardTab, openTool } from './panel-helpers';
import { serveEmptyServices } from './terrain-heights';

const WITH_COORDINATES = 'rooms-lshape-2020.ifc';
const WITHOUT_COORDINATES = 'twin_boxes.ifc';

async function openMap(page) {
  await serveEmptyServices(page);
  await page.addInitScript(() => localStorage.setItem('viewtopia-first-run', 'dismissed'));
  await page.goto('/');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
}

async function dropIfc(page, name) {
  const contents = readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8');
  const drop = await page.evaluateHandle(
    ([fileName, text]) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([text], fileName, { lastModified: 0 }));
      return transfer;
    },
    [name, contents],
  );
  for (const type of ['dragenter', 'drop']) await page.dispatchEvent('body', type, { dataTransfer: drop });
}

const modelOnGlobe = (page) =>
  page.evaluate(() => {
    const { scene } = window.__viewtopiaViewer;
    const primitives = Array.from({ length: scene.primitives.length }, (_, index) => scene.primitives.get(index));
    const models = primitives.filter(({ root }) => root);
    if (models.length !== 1) return `${models.length} models`;
    const { longitude, latitude, height } = scene.globe.ellipsoid.cartesianToCartographic(models[0].boundingSphere.center);
    const degrees = (radians) => ((radians * 180) / Math.PI).toFixed(5);
    return `${degrees(longitude)}, ${degrees(latitude)}, ${height.toFixed(1)} m`;
  });

const expectModelAt = (page, place) => expect.poll(() => modelOnGlobe(page), { timeout: 60000 }).toBe(place);

async function clickElement(page) {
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

const savedHeight = (page) =>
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

test('a dropped IFC stands at its coordinates, with tree, details, storey and a filled section', async ({ page }) => {
  await openMap(page);
  await dropIfc(page, WITH_COORDINATES);

  const panel = page.getByTestId('element-panel');
  await expect(panel).toBeVisible({ timeout: 60000 });
  await expectModelAt(page, '-71.25799, 42.41491, 1.5 m');
  await expect(panel.getByRole('tab')).toHaveText(['Tree', 'Find', 'Count']);
  await expect(panel.getByText('IfcProject')).toBeVisible();

  await clickElement(page);
  await expect(page.getByTestId('local-ifc-element')).toContainText('IfcWall');

  await panel.getByRole('button', { name: 'Enter BIM mode' }).click();
  await panel.getByRole('combobox', { name: 'Storey view' }).click();
  await page.getByRole('option').first().click();
  await panel.getByRole('button', { name: /^Floor plan of/ }).click();
  await expect(page.getByTestId('bim-storey-cut')).toContainText('at height 1.20 m');
  const heightsOfFill = () =>
    page.evaluate(() => {
      const { scene } = window.__viewtopiaViewer;
      const { ellipsoid } = scene.globe;
      return Array.from({ length: scene.primitives.length }, (_, index) => scene.primitives.get(index))
        .map((primitive) => primitive.getGeometryInstanceAttributes && primitive._boundingSphereWC?.[0]?.center)
        .filter(Boolean)
        .map((center) => ellipsoid.cartesianToCartographic(center).height);
    });
  await expect.poll(async () => (await heightsOfFill()).length, { timeout: 30000 }).toBeGreaterThan(0);
  for (const height of await heightsOfFill()) expect(height).toBeCloseTo(1.21, 1);
});

test('an IFC without coordinates is placed by a click, moved, and opened again after a reload', async ({ page }) => {
  await openMap(page);
  await dropIfc(page, WITHOUT_COORDINATES);

  await expect(page.getByTestId('local-ifc-place-notice')).toHaveText('The file has no coordinates.', { timeout: 60000 });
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

  const place = page.getByTestId('local-ifc-place');
  await expect(place).toContainText('At 11.500000, 48.100000, height 0.0 m', { timeout: 30000 });
  await expectModelAt(page, '11.50000, 48.10000, 1.0 m');

  await place.getByRole('button', { name: 'Change the place' }).click();
  await place.getByLabel('Height, m').fill('520');
  await place.getByLabel('Height, m').press('Enter');
  await expectModelAt(page, '11.50000, 48.10000, 521.0 m');

  await expect.poll(() => savedHeight(page)).toBe(520);
  await page.reload();
  await openTool(page, 'Data', 'Data Sources');
  await page.getByRole('tab', { name: 'Files' }).click();
  await page.getByTestId('ifc-saved').getByText(WITHOUT_COORDINATES).click();
  await expect(place).toContainText('height 520.0 m', { timeout: 60000 });
  await expectModelAt(page, '11.50000, 48.10000, 521.0 m');

  await openMapCardTab(page, 'Layers');
  await page.getByTestId('tiles3d-layer-row').click();
  await page.getByTestId('tiles3d-layer-row').getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByTestId('elements-empty')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Undo/ })).toBeDisabled();
});
