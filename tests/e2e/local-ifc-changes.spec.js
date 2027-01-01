import { readFile } from 'node:fs/promises';
import { test, expect } from './console-guard';
import { clickElement, dropIfc, expectModelAt, ifcText, openMap, WITH_COORDINATES } from './local-ifc-helpers';
import { openMapCardTab } from './panel-helpers';
import { signIn } from './terrain-heights';

const ASSET = '1f0e8a52-6f6f-4d0c-9a52-0d6a5c1f7b11';

async function changeReference(page, value) {
  const element = page.getByTestId('local-ifc-element');
  await expect(element).toContainText('IfcWall');
  const editing = element.getByRole('switch', { name: 'Edit properties, Enter saves' });
  if (!(await editing.isChecked())) await editing.click({ force: true });
  await element.getByLabel('Pset_WallCommon.Reference').fill(value);
  await element.getByLabel('Pset_WallCommon.Reference').press('Enter');
}

test('an edit can be undone and downloaded, and an older version stands at the place of the newer one', async ({ page }) => {
  await openMap(page);
  await dropIfc(page, WITH_COORDINATES);
  await expectModelAt(page, '-71.25799, 42.41491, 1.5 m');
  const panel = page.getByTestId('element-panel');

  await clickElement(page);
  await changeReference(page, 'Taken back');
  await panel.getByRole('button', { name: 'Undo edit' }).click({ timeout: 30000 });
  await expect(panel.getByRole('button', { name: 'Undo edit' })).toHaveCount(0, { timeout: 30000 });
  await changeReference(page, 'Changed on the globe');
  const download = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Download the changed IFC' }).click({ timeout: 30000 });
  const changed = await readFile(await (await download).path(), 'utf8');
  expect(changed).toContain('Changed on the globe');
  expect(changed).not.toContain('Taken back');

  await panel.getByRole('tab', { name: 'Compare' }).click();
  const chooser = page.waitForEvent('filechooser');
  await panel.getByRole('button', { name: 'Open the older version' }).click();
  await (await chooser).setFiles({ name: 'older.ifc', mimeType: 'application/x-step', buffer: Buffer.from(ifcText(WITH_COORDINATES)) });
  await expect(panel.getByTestId('ifc-change-counts')).toContainText('Unchanged', { timeout: 60000 });
  await expect(panel.getByTestId('ifc-changes').getByRole('button')).toHaveCount(1);

  const placesOfModels = () =>
    page.evaluate(() => {
      const { scene } = window.__viewtopiaViewer;
      return Array.from({ length: scene.primitives.length }, (_, index) => scene.primitives.get(index))
        .filter(({ root }) => root)
        .map(({ modelMatrix }) => [12, 13, 14].map((index) => modelMatrix[index].toFixed(2)).join());
    });
  await expect.poll(async () => (await placesOfModels()).length, { timeout: 30000 }).toBe(2);
  await openMapCardTab(page, 'Layers');
  await expect(page.getByTestId('tiles3d-layer-row')).toHaveCount(1);
  const [before] = await placesOfModels();
  await panel.getByRole('tab', { name: 'Tree' }).click();
  await panel.getByRole('button', { name: 'Change the place' }).click();
  await panel.getByLabel('Height, m').fill('300');
  await panel.getByLabel('Height, m').press('Enter');
  await expect.poll(async () => (await placesOfModels())[0]).not.toBe(before);
  const [newer, older] = await placesOfModels();
  expect(older).toBe(newer);

  await panel.getByRole('tab', { name: 'Compare' }).click();
  await panel.getByRole('button', { name: 'Close comparison' }).click();
  await expect.poll(async () => (await placesOfModels()).length).toBe(1);
});

test('Upload stores the edited file with its place, and the tiles of the server replace the layer', async ({ page }) => {
  await signIn(page, 'jwt-token');
  await openMap(page);
  let uploaded = null;
  let isReady = false;
  await page.route('**/v1/assets/**', (route) => route.fulfill({ json: { items: [], nodes: [], groups: [], total: 0 } }));
  await page.route('**/tiles/v1/assets', (route) => {
    if (route.request().method() !== 'POST') return route.fulfill({ json: [] });
    uploaded = route.request().postDataBuffer().toString('utf8');
    return route.fulfill({ json: { id: ASSET } });
  });
  await page.route(`**/tiles/v1/assets/${ASSET}`, (route) =>
    route.fulfill({ json: { id: ASSET, status: isReady ? 'ready' : 'tiling', tile_key: 'key' } }),
  );
  await page.route(`**/tiles/v1/assets/${ASSET}/tileset.json*`, (route) =>
    route.fulfill({
      json: {
        asset: { version: '1.1' },
        geometricError: 0,
        root: { boundingVolume: { region: [0.2, 0.83, 0.2001, 0.8301, 0, 10] }, geometricError: 0 },
      },
    }),
  );
  await dropIfc(page, WITH_COORDINATES);
  await expectModelAt(page, '-71.25799, 42.41491, 1.5 m');
  await clickElement(page);
  await changeReference(page, 'Sent to the server');
  await expect(page.getByRole('button', { name: 'Undo edit' })).toBeVisible({ timeout: 30000 });

  await openMapCardTab(page, 'Layers');
  const row = page.getByTestId('tiles3d-layer-row');
  await row.click();
  await row.getByRole('button', { name: 'Upload' }).click();
  const offer = page.getByTestId('ifc-upload-offer');
  await expect(offer).toContainText('stored under Assets');
  await offer.getByRole('button', { name: 'Upload' }).click();

  await expect(offer).toHaveCount(0);
  expect(uploaded).toContain('Sent to the server');
  expect(uploaded).not.toContain('name="longitude"');
  await expect(row).toContainText('Local IFC');
  isReady = true;
  await expect(row).toContainText('3D tiles', { timeout: 30000 });
  await expect(row).toContainText(WITH_COORDINATES);
});
