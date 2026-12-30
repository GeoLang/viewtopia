import { readFileSync } from 'node:fs';
import { test, expect } from '../console-guard';
import { openApp, openBasemapRendererControl, openTool } from '../panel-helpers';

const DESCRIPTION = readFileSync(
  new URL('../../fixtures/blm_deed_with_a_curve.txt', import.meta.url),
  'utf8',
);

// BLM, Specifications for Descriptions of Land, chapter III
const DEED = [
  { direction: 'South 00° 16\' 00" West', distance: '450.78' },
  { direction: 'South 89° 54\' 41" West', distance: '1325.26' },
  { direction: 'North 00° 12\' 00" East', distance: '823.02' },
  { direction: 'South 78° 48\' 00" East', distance: '462.00' },
  { radius: '419.43', 'central angle': '42° 57\' 00"', arc: '314.42' },
  { direction: 'South 35° 51\' 00" East', distance: '327.16' },
  { direction: 'North 70° 20\' 02" East', distance: '447.26' },
];

async function pick(page, panel, label, option) {
  await panel.getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

const sourceFeatures = (page, source) =>
  page.evaluate(
    (prefix) => {
      const map = window.__viewtopiaMap;
      const id = Object.keys(map?.getStyle()?.sources ?? {}).find((known) => known.startsWith(prefix));
      return id ? map.getSource(id).serialize().data.features : [];
    },
    source,
  );

test('a typed deed shows its area and is added to the drawn features', async ({ page }) => {
  await openApp(page);
  await openBasemapRendererControl(page);
  await page.getByRole('combobox', { name: 'Renderer' }).click();
  await page.getByRole('option', { name: 'MapLibre' }).click();
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });

  await openTool(page, 'Plugins', 'Survey');
  const panel = page.locator('main').locator('[class*="mantine-Paper-root"]').filter({ hasText: 'Projected CRS' });
  await expect(panel).toHaveCount(1);

  await pick(page, panel, 'Deed unit', 'US survey foot');
  await panel.getByLabel('Projected CRS').fill('EPSG:26850');
  await panel.getByRole('button', { name: 'Pick on map' }).click();
  await page.evaluate(() => window.__viewtopiaMap.jumpTo({ center: [-94.25, 45.5], zoom: 14 }));
  await page.locator('.maplibregl-canvas').first().click({ position: { x: 200, y: 300 } });
  await expect(panel.getByLabel('Start easting')).toHaveValue(/^2\d{6}\.\d{3}$/, { timeout: 30000 });

  for (const [index, course] of DEED.entries()) {
    if (index > 0) await panel.getByRole('button', { name: 'Add course' }).click();
    if ('radius' in course) await pick(page, panel, `Course ${index + 1} type`, 'Tangent curve');
    for (const [field, value] of Object.entries(course)) {
      await panel.getByLabel(`Course ${index + 1} ${field}`, { exact: true }).fill(value);
    }
  }
  await expect(panel.getByTestId('survey-report')).toContainText('17.64');

  await panel.getByLabel('Course 6 direction').fill('South 35° 51\' 00" West');
  await panel.getByLabel('Course 6 distance').fill('827.16');
  await expect(panel.getByTestId('survey-report')).toContainText('No area: course 2 and course 6 cross');
  await expect(panel.getByRole('button', { name: 'Add to map' })).toBeDisabled();
  await panel.getByLabel('Course 6 direction').fill(DEED[5].direction);
  await panel.getByLabel('Course 6 distance').fill(DEED[5].distance);
  await expect(panel.getByTestId('survey-report')).toContainText('17.64');
  await expect
    .poll(async () => (await sourceFeatures(page, 'agent-layer-survey-deed')).length, { timeout: 60000 })
    .toBe(1);

  await panel.getByRole('button', { name: 'Add to map' }).click();
  await expect
    .poll(async () => (await sourceFeatures(page, 'draw-features')).map((f) => f.geometry.type), {
      timeout: 60000,
    })
    .toEqual(['Polygon']);
  await page.screenshot({ path: 'test-results/survey.png' });

  await panel.getByRole('button', { name: 'Legal description' }).click();
  await panel.getByLabel('Paste description').fill(DESCRIPTION);
  await panel.getByRole('button', { name: 'Read description' }).click();
  await expect(panel.getByTestId('survey-passed-over')).toContainText('867.90 feet');
  await expect(panel.getByLabel('Course 7 distance')).toHaveValue('447.26');
  await expect(panel.getByTestId('survey-report')).toContainText('17.64');
  await page.screenshot({ path: 'test-results/survey-description.png', fullPage: true });

  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect.poll(async () => (await sourceFeatures(page, 'draw-features')).length).toBe(1);
});
