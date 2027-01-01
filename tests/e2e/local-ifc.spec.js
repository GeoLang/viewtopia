import { test, expect } from './console-guard';
import {
  clickElement,
  clickPlace,
  dropIfc,
  expectModelAt,
  openMap,
  savedHeight,
  WITH_COORDINATES,
  WITHOUT_COORDINATES,
} from './local-ifc-helpers';
import { openMapCardTab, openTool } from './panel-helpers';

test('a dropped IFC stands at its coordinates, with tree, details, storey and a filled section', async ({ page }) => {
  await openMap(page);
  await dropIfc(page, WITH_COORDINATES);

  const panel = page.getByTestId('element-panel');
  await expect(panel).toBeVisible({ timeout: 60000 });
  await expectModelAt(page, '-71.25799, 42.41491, 1.5 m');
  await expect(panel.getByRole('tab')).toHaveText(['Tree', 'Find', 'Count', 'Check', 'Issues', 'Compare']);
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
  await clickPlace(page);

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
