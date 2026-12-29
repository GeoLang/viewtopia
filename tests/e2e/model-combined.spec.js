import { readFile } from 'node:fs/promises';
import { test, expect, allowConsoleError } from './console-guard';
import { serveBasemapsLocally } from './local-basemap';
import {
  ASSETS,
  clickAnElement,
  editorHeaders,
  ifcFixture,
  openModelPanel,
  openViewer,
  uploadAsset,
  uploadModel,
  waitForTileset,
} from './model-helpers';
import { PANEL, openTool } from './panel-helpers';

const EDITOR = 'model-combined-e2e';
const SHARED_ID = '0TwinBox01000000000000';

const layerIds = (page) => page.evaluate(() => {
  const { primitives } = window.__viewtopiaViewer.scene;
  return Array.from({ length: primitives.length }, (_, index) => primitives.get(index))
    .filter((primitive) => primitive?.root)
    .map((primitive) => /assets\/([^/]+)\//.exec(primitive.resource.url)[1])
    .sort();
});

const shownElements = (page, assetId, elementId) => page.evaluate(([asset, element]) => {
  const { primitives } = window.__viewtopiaViewer.scene;
  const shown = [];
  const visit = (tile) => {
    const { content } = tile;
    for (let index = 0; index < (content?.featuresLength ?? 0); index += 1) {
      const feature = content.getFeature(index);
      if (feature.getProperty('asset_id') === element) shown.push(feature.show);
    }
    tile.children.forEach(visit);
  };
  for (let index = 0; index < primitives.length; index += 1) {
    const primitive = primitives.get(index);
    if (primitive?.root && primitive.resource.url.includes(asset)) visit(primitive.root);
  }
  return shown;
}, [assetId, elementId]);

test('two models open as one building at their newest versions, and a guest searches both', async ({ page, browser }, testInfo) => {
  test.setTimeout(300_000);
  await openViewer(page, EDITOR);
  allowConsoleError(page, /Failed to load resource.*\/(assets|terrain\/bundles)\//);
  const stamp = Date.now();
  const [wallsName, pipesName] = [`walls-${stamp}.ifc`, `pipes-${stamp}.ifc`];
  const combinedName = `Building ${stamp}`;
  const boxes = await ifcFixture();
  const pipes = boxes.replaceAll("'Box ", "'Pipe ");
  const uploadPipes = (content, extra = {}) =>
    uploadAsset(page, EDITOR, { name: pipesName, content, fields: { longitude: '12.3515', latitude: '45.45', ...extra } });
  const [wallsId, firstPipesId] = await Promise.all([
    uploadModel(page, EDITOR, { name: wallsName, ifc: boxes }),
    uploadPipes(pipes),
  ]);
  const uploaded = [wallsId, firstPipesId];
  const guestContext = await browser.newContext();

  try {
    await page.getByRole('button', { name: 'Live', exact: true }).click();
    await page.getByPlaceholder('New live map name…').fill(combinedName);
    await page.getByTestId('start-live-session').click();
    await expect(page.getByTestId('live-document-name')).toHaveText(combinedName);

    await openModelPanel(page, { id: wallsId, name: wallsName });
    await openTool(page, 'Data', 'Assets');
    const pipesRow = page.getByTestId(`assets-row-${firstPipesId}`);
    await pipesRow.getByRole('button', { name: `Add ${pipesName} to globe` }).click();
    await openTool(page, 'Data', 'Model Elements');
    const panel = page.getByTestId('element-panel');
    await panel.getByRole('button', { name: 'Combine the 2 models on the map' }).click();
    await panel.getByLabel('Name of the combined model').fill(combinedName);
    await panel.getByRole('button', { name: 'Save' }).click();
    await expect(panel.getByRole('textbox', { name: 'Combined model' })).toHaveValue(combinedName);

    const newestPipesId = await uploadPipes(pipes.replaceAll("'Pipe 01'", "'Valve 01'"), { base_asset_id: firstPipesId });
    uploaded.push(newestPipesId);
    await panel.getByRole('button', { name: 'Close panel' }).click();
    await openTool(page, 'Data', 'Model Elements');
    await panel.getByRole('textbox', { name: 'Combined model' }).click();
    await page.getByRole('option', { name: combinedName }).click();
    await expect.poll(() => layerIds(page), { timeout: 60_000 }).toEqual([wallsId, newestPipesId].sort());

    await panel.getByLabel('Search all models').fill('01');
    await panel.getByRole('button', { name: 'Search' }).click();
    const walls = panel.getByTestId(`model-branch-${wallsId}`);
    const newestPipes = panel.getByTestId(`model-branch-${newestPipesId}`);
    await expect(walls.getByTestId(`element-row-${SHARED_ID}`)).toContainText('Box 01');
    await expect(newestPipes.getByTestId(`element-row-${SHARED_ID}`)).toContainText('Valve 01');

    await newestPipes.getByTestId(`element-row-${SHARED_ID}`).click();
    await expect(panel.getByTestId('element-counts')).toHaveText('1 selected, 0 hidden');
    await expect(panel.getByTestId('element-properties')).toContainText('Valve 01');
    await panel.getByRole('button', { name: 'Hide', exact: true }).click();
    await expect.poll(() => shownElements(page, newestPipesId, SHARED_ID), { timeout: 60_000 }).toEqual([false]);
    await expect.poll(() => shownElements(page, wallsId, SHARED_ID), { timeout: 60_000 }).toEqual([true]);
    await page.screenshot({ path: testInfo.outputPath('combined.png') });

    await panel.getByRole('tab', { name: 'Quantities' }).click();
    await panel.getByRole('button', { name: 'New grouping' }).click();
    await panel.getByLabel('Name', { exact: true }).fill('By class');
    await panel.getByRole('button', { name: 'One group per value' }).click();
    await panel.getByRole('button', { name: 'Save' }).click();
    const byModel = panel.getByTestId('quantities-by-model').locator('tbody tr');
    await expect(byModel).toHaveCount(2);
    await expect(byModel.filter({ hasText: wallsName })).toHaveCount(1);
    await expect(byModel.filter({ hasText: pipesName })).toHaveCount(1);
    const elementCount = async (row) => Number((await row.locator('td').nth(1).innerText()).replaceAll(',', ''));
    const total = await elementCount(panel.getByTestId('quantity-table').locator('tbody tr').last());
    expect(total).toBeGreaterThan(0);
    expect((await elementCount(byModel.first())) + (await elementCount(byModel.last()))).toBe(total);
    const downloading = page.waitForEvent('download');
    await panel.getByRole('button', { name: 'Download CSV' }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe(`${combinedName} By class.csv`);
    const [header, ...rows] = (await readFile(await download.path(), 'utf8')).trimEnd().split('\r\n');
    expect(header).toMatch(/^model,model_id,element_id,/);
    expect(rows.filter((row) => row.startsWith(`${wallsName},${wallsId},`)).length).toBeGreaterThan(0);
    expect(rows.filter((row) => row.startsWith(`${pipesName},${firstPipesId},`)).some((row) => row.includes('Valve 01'))).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('quantities.png') });

    await page.getByRole('button', { name: 'Share this live map' }).click();
    await page.getByTestId('create-share-link').click();
    const link = await page.getByTestId('share-link').inputValue();
    const guest = await guestContext.newPage();
    await serveBasemapsLocally(guest);
    await guest.goto(link);
    await guest.waitForFunction(() => !!window.__viewtopiaViewer, null, { timeout: 60_000 });
    await expect.poll(() => layerIds(guest), { timeout: 60_000 }).toEqual([wallsId, newestPipesId].sort());
    await waitForTileset(guest);
    await clickAnElement(guest);
    await guest.locator(PANEL).filter({ hasText: 'Feature Info' })
      .getByRole('button', { name: 'Model tree and properties' }).click();
    const guestPanel = guest.getByTestId('element-panel');
    await expect(guestPanel.getByTestId('combined-models')).toHaveCount(0);
    await guestPanel.getByRole('textbox', { name: 'Model' }).click();
    await guest.getByRole('option', { name: 'All models' }).click();
    await guestPanel.getByLabel('Search all models').fill('01');
    await guestPanel.getByRole('button', { name: 'Search' }).click();
    await expect(guestPanel.getByTestId(`model-branch-${wallsId}`)).toContainText('Box 01');
    await expect(guestPanel.getByTestId(`model-branch-${newestPipesId}`)).toContainText('Valve 01');
    await guest.screenshot({ path: testInfo.outputPath('guest.png') });
  } finally {
    await guestContext.close();
    for (const id of uploaded) await page.request.delete(`${ASSETS}/${id}`, { headers: editorHeaders(EDITOR) });
  }
});
