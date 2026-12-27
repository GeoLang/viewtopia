import { readFile } from 'node:fs/promises';
import { test, expect, allowConsoleError } from './console-guard';
import { serveBasemapsLocally } from './local-basemap';
import {
  ASSETS,
  clickAnElement,
  editorHeaders,
  openModelPanel,
  openViewer,
  uploadModel,
  waitForTileset,
} from './model-helpers';
import { PANEL } from './panel-helpers';

const EDITOR = 'model-revit-e2e';
const ISSUE = 'Wall too close to the door';

const fixture = (name) => readFile(new URL(`./fixtures/${name}`, import.meta.url));

test('a Revit file is shared for viewing, and its issue is on the same element of the IFC export', async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(600_000);
  const headers = editorHeaders(EDITOR);
  await openViewer(page, EDITOR);
  allowConsoleError(page, /Failed to load resource.*\/(assets|terrain\/bundles)\//);
  const name = `${EDITOR}-${Date.now()}`;
  const revitName = `${name}.rvt`;
  const exportName = `${name}.ifc`;
  const revitId = await uploadModel(page, EDITOR, { name: revitName, ifc: await fixture('rooms-lshape-2020.rvt') });
  const uploaded = [revitId];
  const guestContext = await browser.newContext();

  try {
    await page.getByRole('button', { name: 'Live', exact: true }).click();
    await page.getByPlaceholder('New live map name…').fill(name);
    await page.getByTestId('start-live-session').click();
    await expect(page.getByTestId('live-document-name')).toHaveText(name);
    const revitModel = await openModelPanel(page, { id: revitId, name: revitName });
    await expect(revitModel.getByTestId('elements-converted-from-revit')).toBeVisible();
    await expect(revitModel.getByRole('tab')).toHaveText(['Elements', 'Schedule', 'Issues', 'Versions']);
    await waitForTileset(page);
    const elementId = await clickAnElement(page);
    await expect(revitModel.getByTestId(`element-row-${elementId}`)).toBeVisible();
    await expect(revitModel.getByTestId('element-geometry')).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('revit.png') });

    await revitModel.getByRole('tab', { name: 'Issues' }).click();
    await revitModel.getByRole('button', { name: 'New topic' }).click();
    const form = revitModel.getByTestId('bcf-topic-form');
    await form.getByLabel('Title').fill(ISSUE);
    await form.getByRole('textbox', { name: 'Type' }).fill('DEFECT');
    await form.getByRole('textbox', { name: 'Status' }).fill('OPEN');
    await form.getByLabel('Add the current view as a viewpoint').check();
    await form.getByRole('button', { name: 'Save topic' }).click();
    await expect(revitModel.getByTestId('bcf-topic-detail')).toContainText(ISSUE);

    await page.getByRole('button', { name: 'Share this live map' }).click();
    await page.getByTestId('create-share-link').click();
    const link = await page.getByTestId('share-link').inputValue();
    const guest = await guestContext.newPage();
    await serveBasemapsLocally(guest);
    await guest.goto(link);
    await guest.waitForFunction(() => !!window.__viewtopiaViewer, null, { timeout: 60_000 });
    await waitForTileset(guest);
    const guestElementId = await clickAnElement(guest);
    await guest
      .locator(PANEL)
      .filter({ hasText: 'Feature Info' })
      .getByRole('button', { name: 'Model tree and properties' })
      .click();
    const guestModel = guest.getByTestId('element-panel');
    await expect(guestModel.getByTestId(`element-row-${guestElementId}`)).toBeVisible();
    await expect(guestModel.locator('[data-testid^="element-property-set-"]').first()).toBeVisible();
    await expect(guestModel.getByTestId('elements-converted-from-revit')).toBeVisible();
    await expect(guestModel.getByRole('tab')).toHaveText(['Elements', 'Schedule']);
    await expect(guestModel.getByTestId('elements-error')).toHaveCount(0);
    await guest.screenshot({ path: testInfo.outputPath('guest.png') });
    await guestContext.close();

    const exportId = await uploadModel(page, EDITOR, {
      name: exportName,
      ifc: await fixture('rooms-lshape-2020.ifc'),
      baseAssetId: revitId,
    });
    uploaded.push(exportId);
    await openViewer(page, EDITOR);
    const exported = await openModelPanel(page, { id: exportId, name: exportName });
    await expect(exported.getByRole('tab')).toHaveText([
      'Elements',
      'Quantities',
      'Clashes',
      'Schedule',
      'Issues',
      'Versions',
      'IDS',
    ]);
    await expect(exported.getByTestId('elements-converted-from-revit')).toHaveCount(0);
    await waitForTileset(page);
    await exported.getByRole('tab', { name: 'Issues' }).click();
    await exported.getByText(ISSUE).click();
    await expect(exported.getByTestId('bcf-restored')).toContainText('1 selected and 0 hidden');
    await exported.getByRole('tab', { name: 'Elements' }).click();
    await expect(exported.getByTestId('element-counts')).toHaveText('1 selected, 0 hidden');
    await page.screenshot({ path: testInfo.outputPath('issue-on-export.png') });

    await exported.getByRole('tab', { name: 'Quantities' }).click();
    await exported.getByRole('button', { name: 'New grouping' }).click();
    await exported.getByLabel('Name', { exact: true }).fill('By class');
    await exported.getByRole('button', { name: 'One group per value' }).click();
    await exported.getByRole('button', { name: 'Save' }).click();
    await expect(exported.getByTestId('quantity-table')).toContainText('IfcWall');
  } finally {
    await guestContext.close();
    for (const id of uploaded.reverse()) await page.request.delete(`${ASSETS}/${id}`, { headers });
  }
});
