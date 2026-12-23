import { test, expect, allowConsoleError } from './console-guard';
import { MENU_ITEM } from './panel-helpers';
import { mintToken } from '../../scripts/platform-token.mjs';

/**
 * A deed typed in the Survey plugin is saved into the open project, ptolemy's
 * native coordinates are read back directly, "Open deed" fills the table, and
 * "Save changes" replaces the parcel unless it was changed since it was opened.
 *
 *   npx playwright test -c playwright.platform.config.js tests/e2e/survey-parcels.spec.js
 */

const PTOLEMY = 'http://localhost:3000/api/v1';
const BROWSER_USER = 'survey-parcels-e2e';
const START = { easting: 2624666.123456789, northing: 656166.987654321 };
const COURSES = [
  ['N 90°00\'00" E', '100.25'],
  ['N 0°00\'00" E', '200.5'],
  ['S 90°00\'00" W', '100.25'],
  ['S 0°00\'00" W', '200.5'],
];

async function ptolemy(path, token, body) {
  const response = await fetch(`${PTOLEMY}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body && JSON.stringify(body),
  });
  const text = await response.text();
  expect(response.ok, `${path} ${response.status} ${text}`).toBe(true);
  return JSON.parse(text);
}

// little-endian WKB of a 2D line: byte order, type, count, then x and y doubles
function lineCoordinates(hex) {
  const bytes = Buffer.from(hex, 'hex');
  const count = bytes.readUInt32LE(5);
  return Array.from({ length: count }, (_, index) => [
    bytes.readDoubleLE(9 + 16 * index),
    bytes.readDoubleLE(17 + 16 * index),
  ]);
}

async function pick(page, panel, label, option) {
  await panel.getByRole('textbox', { name: label }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

test('a parcel saved from a deed keeps its coordinates and opens as the same deed', async ({ page }) => {
  test.setTimeout(180_000);
  const token = mintToken({ role: 'admin', sub: BROWSER_USER });
  expect(token, 'PLATFORM_JWT_SECRET is not set, so no project can be made').toBeTruthy();
  const workspace = await ptolemy('/workspaces', token, { name: `survey-e2e-${Date.now()}` });
  const project = await ptolemy(`/workspaces/${workspace.id}/projects`, token, {
    name: `survey-${Date.now()}`,
  });

  // nobody has saved a map for this project, and chromium logs the 404
  allowConsoleError(page, /Failed to load resource.*\/state\/map/);
  await page.addInitScript(
    (seed) => {
      localStorage.setItem('viewtopia-tour-done', '1');
      localStorage.setItem('viewtopia-first-run', 'dismissed');
      localStorage.setItem('viewtopia_auth', JSON.stringify(seed.auth));
      localStorage.setItem('viewtopia-active-project', seed.projectId);
    },
    { auth: { user: { name: BROWSER_USER }, token }, projectId: project.id },
  );
  await page.goto('/');

  await page.getByRole('button', { name: /^Plugins/ }).click();
  await page.locator(MENU_ITEM).getByText('Survey', { exact: true }).click();
  const panel = page
    .locator('main')
    .locator('[class*="mantine-Paper-root"]')
    .filter({ hasText: 'Projected CRS' });
  await pick(page, panel, 'Deed unit', 'US survey foot');
  await panel.getByLabel('Projected CRS').fill('EPSG:26850');
  await panel.getByLabel('Start easting').fill(String(START.easting));
  await panel.getByLabel('Start northing').fill(String(START.northing));
  for (const [index, [direction, distance]] of COURSES.entries()) {
    if (index > 0) await panel.getByRole('button', { name: 'Add course' }).click();
    await panel.getByLabel(`Course ${index + 1} direction`).fill(direction);
    await panel.getByLabel(`Course ${index + 1} distance`).fill(distance);
  }
  await expect(panel.getByTestId('survey-report')).toContainText('acres');

  await panel.getByRole('button', { name: 'Saved parcels' }).click();
  await panel.getByLabel('Parcel name').fill('Lot 4');
  await panel.getByRole('button', { name: 'Save parcel' }).click();
  await expect(panel.getByTestId('survey-saved')).toBeVisible({ timeout: 30_000 });

  const lines = (await ptolemy('/datasets', token)).find(
    ({ name }) => name === `Survey parcel lines ${project.id}`,
  );
  const [branch] = await ptolemy(`/datasets/${lines.id}/branches`, token);
  const { features } = await ptolemy(`/branches/${branch.id}/features`, token);
  expect(features).toHaveLength(COURSES.length);
  const first = features.find(({ properties }) => properties.course === 1);
  expect(first.properties.Distance).toBeCloseTo(100.25, 9);
  const native = await ptolemy(`/branches/${branch.id}/features/${first.id}/native`, token);
  expect(native.native_srid).toBe(26850);
  expect(lineCoordinates(native.native_geometry_wkb_hex)[0]).toEqual([START.easting, START.northing]);

  await panel.getByLabel('Course 1 distance').fill('1');
  await panel.getByLabel('Start easting').fill('0');
  await pick(page, panel, 'Saved parcel', 'Lot 4');
  await panel.getByRole('button', { name: 'Open deed' }).click();
  await expect(panel.getByLabel('Course 1 distance')).toHaveValue('100.25');
  await expect(panel.getByLabel('Course 4 direction')).toHaveValue(COURSES[3][0]);
  await expect(panel.getByLabel('Start easting')).toHaveValue(String(START.easting));
  await expect(panel.getByLabel('Start northing')).toHaveValue(String(START.northing));

  const parcels = (await ptolemy('/datasets', token)).find(
    ({ name }) => name === `Survey parcels ${project.id}`,
  );
  const [parcelBranch] = await ptolemy(`/datasets/${parcels.id}/branches`, token);
  const storedParcels = async () =>
    (await ptolemy(`/branches/${parcelBranch.id}/features`, token)).features;
  const [saved] = await storedParcels();
  await panel.getByLabel('Course 1 distance').fill('150');
  await panel.getByLabel('Course 3 distance').fill('150');
  await panel.getByRole('button', { name: 'Save changes to Lot 4' }).click();
  await expect(panel.getByTestId('survey-saved')).toContainText('Changes saved', { timeout: 30_000 });
  const [changed, ...others] = await storedParcels();
  expect(others).toEqual([]);
  expect(changed.id).toBe(saved.id);
  expect(changed.properties.acres).toBeCloseTo((150 * 200.5) / 43560, 4);
  const changedLines = (await ptolemy(`/branches/${branch.id}/features`, token)).features;
  expect(changedLines.map(({ id }) => id).sort()).toEqual(features.map(({ id }) => id).sort());
  const changedNative = await ptolemy(`/branches/${branch.id}/features/${first.id}/native`, token);
  expect(changedNative.native_srid).toBe(26850);
  const [start, end] = lineCoordinates(changedNative.native_geometry_wkb_hex);
  expect(start).toEqual([START.easting, START.northing]);
  expect(end[0] - start[0]).toBeCloseTo(150, 6);

  await ptolemy(`/branches/${branch.id}/commit`, token, {
    message: 'change a line in another program',
    author: BROWSER_USER,
    operations: [{ type: 'update', feature_id: first.id, properties: { ...first.properties, scale: 1.5 } }],
  });
  await panel.getByLabel('Course 1 distance').fill('140');
  await panel.getByRole('button', { name: 'Save changes to Lot 4' }).click();
  await expect(panel.getByText('"Lot 4" was changed after you opened it')).toBeVisible();
  expect((await storedParcels())[0].properties.acres).toEqual(changed.properties.acres);
});
