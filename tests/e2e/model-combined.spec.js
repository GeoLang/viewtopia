import { readFile } from 'node:fs/promises';
import { test, expect, allowConsoleError } from './console-guard';
import { serveBasemapsLocally } from './local-basemap';
import {
  ASSETS,
  boxesIfc,
  clickAnElement,
  editorHeaders,
  ifcFixture,
  openModelPanel,
  openViewer,
  uploadAsset,
  uploadModel,
  waitForTileset,
  waitForViewer,
} from './model-helpers';
import { PANEL, openTool } from './panel-helpers';

const EDITOR = 'model-combined-e2e';
const SHARED_ID = '0TwinBox01000000000000';
const LONG_NAME = 'Valve 01 with a name wider than the list it is shown in';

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

const startLiveMap = async (page, name) => {
  await page.getByRole('button', { name: 'Live', exact: true }).click();
  await page.getByPlaceholder('New live map name…').fill(name);
  await page.getByTestId('start-live-session').click();
  await expect(page.getByTestId('live-document-name')).toHaveText(name);
};

const openAsGuest = async (page, guestContext) => {
  await page.getByRole('button', { name: 'Share this live map' }).click();
  await page.getByTestId('create-share-link').click();
  const link = await page.getByTestId('share-link').inputValue();
  const guest = await guestContext.newPage();
  await serveBasemapsLocally(guest);
  await guest.goto(link);
  await waitForViewer(guest);
  return guest;
};

const openGuestPanel = async (guest) => {
  await waitForTileset(guest);
  await clickAnElement(guest);
  await guest.locator(PANEL).filter({ hasText: 'Feature Info' })
    .getByRole('button', { name: 'Model tree and properties' }).click();
  return guest.getByTestId('element-panel');
};

const openCombinedAsGuest = async (guest, panel, name) => {
  await panel.getByRole('combobox', { name: 'Combined model' }).click();
  await guest.getByRole('option', { name }).click();
  await expect(panel.getByRole('tab')).toHaveText(['Elements', 'Quantities', 'Clashes', 'Schedule']);
};

test('two models open as one building at their newest versions, and a guest searches and measures both', async ({ page, browser }, testInfo) => {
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
    await startLiveMap(page, combinedName);
    await openModelPanel(page, { id: wallsId, name: wallsName });
    await openTool(page, 'Data', 'Assets');
    const pipesRow = page.getByTestId(`assets-row-${firstPipesId}`);
    await pipesRow.getByRole('button', { name: `Add ${pipesName} to globe` }).click();
    await openTool(page, 'Data', 'Model Elements');
    const panel = page.getByTestId('element-panel');
    await panel.getByRole('button', { name: 'Combine the 2 models on the map' }).click();
    await panel.getByLabel('Name of the combined model').fill(combinedName);
    await panel.getByRole('button', { name: 'Save' }).click();
    await expect(panel.getByRole('combobox', { name: 'Combined model' })).toHaveValue(combinedName);

    const newestPipesId = await uploadPipes(pipes.replaceAll("'Pipe 01'", `'${LONG_NAME}'`), { base_asset_id: firstPipesId });
    uploaded.push(newestPipesId);
    await panel.getByRole('button', { name: 'Close panel' }).click();
    await openTool(page, 'Data', 'Model Elements');
    await panel.getByRole('combobox', { name: 'Combined model' }).click();
    await page.getByRole('option', { name: combinedName }).click();
    await expect.poll(() => layerIds(page), { timeout: 60_000 }).toEqual([wallsId, newestPipesId].sort());

    await panel.getByLabel('Search all models').fill('01');
    await panel.getByRole('button', { name: 'Search' }).click();
    const walls = panel.getByTestId(`model-branch-${wallsId}`);
    const newestPipes = panel.getByTestId(`model-branch-${newestPipesId}`);
    await expect(walls.getByTestId(`element-row-${SHARED_ID}`)).toContainText('Box 01');
    await expect(newestPipes.getByTestId(`element-row-${SHARED_ID}`)).toContainText('Valve 01');
    expect(await newestPipes.evaluate((branch) => branch.scrollWidth - branch.clientWidth)).toBe(0);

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
    const ownerTotals = await panel.getByTestId('quantity-table').innerText();
    const downloading = page.waitForEvent('download');
    await panel.getByRole('button', { name: 'Download CSV' }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe(`${combinedName} By class.csv`);
    const [header, ...rows] = (await readFile(await download.path(), 'utf8')).trimEnd().split('\r\n');
    expect(header).toMatch(/^model,model_id,element_id,/);
    expect(rows.filter((row) => row.startsWith(`${wallsName},${wallsId},`)).length).toBeGreaterThan(0);
    expect(rows.filter((row) => row.startsWith(`${pipesName},${firstPipesId},`)).some((row) => row.includes('Valve 01'))).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('quantities.png') });

    const guest = await openAsGuest(page, guestContext);
    await expect.poll(() => layerIds(guest), { timeout: 60_000 }).toEqual([wallsId, newestPipesId].sort());
    const guestPanel = await openGuestPanel(guest);
    await openCombinedAsGuest(guest, guestPanel, combinedName);
    await guestPanel.getByLabel('Search all models').fill('01');
    await guestPanel.getByRole('button', { name: 'Search' }).click();
    await expect(guestPanel.getByTestId(`model-branch-${wallsId}`)).toContainText('Box 01');
    await expect(guestPanel.getByTestId(`model-branch-${newestPipesId}`)).toContainText('Valve 01');
    await guest.screenshot({ path: testInfo.outputPath('guest.png') });
    await guestPanel.getByRole('tab', { name: 'Quantities' }).click();
    expect(await guestPanel.getByTestId('quantity-table').innerText()).toBe(ownerTotals);
    await expect(guestPanel.getByTestId('quantities-by-model').locator('tbody tr')).toHaveCount(2);
    await expect(guestPanel.getByTestId('quantities-csv')).toHaveCount(0);
    await expect(guestPanel.getByRole('button', { name: 'New grouping' })).toHaveCount(0);
    await expect(guestPanel.getByTestId('elements-error')).toHaveCount(0);
    await guest.screenshot({ path: testInfo.outputPath('guest-quantities.png') });
  } finally {
    await guestContext.close();
    for (const id of uploaded) await page.request.delete(`${ASSETS}/${id}`, { headers: editorHeaders(EDITOR) });
  }
});

const WALL = '0clashwall000000000000';
const SLAB = '0clashslab000000000000';
const BEAM = '0clashbeam000000000000';
const SCHEDULE = [
  'ERMHDR\t20.12',
  '%T\tTASK',
  '%F\ttask_id\ttask_code\ttask_name\ttarget_start_date\ttarget_end_date',
  '%R\t1\tW\tWalls\t2027-03-01 08:00\t2027-03-05 17:00',
  '%R\t2\tB\tBeams\t2027-03-08 08:00\t2027-03-12 17:00',
  '%E',
  '',
].join('\r\n');

const featureColors = (page, assetId) => page.evaluate((asset) => {
  const { primitives } = window.__viewtopiaViewer.scene;
  const colors = {};
  const visit = (tile) => {
    for (let index = 0; index < (tile.content?.featuresLength ?? 0); index += 1) {
      const feature = tile.content.getFeature(index);
      colors[feature.getProperty('asset_id')] = feature.color.toCssHexString();
    }
    tile.children.forEach(visit);
  };
  for (let index = 0; index < primitives.length; index += 1) {
    const primitive = primitives.get(index);
    if (primitive?.root && primitive.resource.url.includes(asset)) visit(primitive.root);
  }
  return colors;
}, assetId);

test('two models are tested against each other and built by one schedule, for a guest too', async ({ page, browser }, testInfo) => {
  test.setTimeout(300_000);
  await openViewer(page, EDITOR);
  allowConsoleError(page, /Failed to load resource.*\/(assets|terrain\/bundles)\//);
  const stamp = Date.now();
  const [wallsName, beamsName, combinedName] = [`walls-${stamp}.ifc`, `beams-${stamp}.ifc`, `Clashing ${stamp}`];
  const [wallsId, beamsId] = await Promise.all([
    uploadModel(page, EDITOR, {
      name: wallsName,
      ifc: boxesIfc([
        { ifcClass: 'IfcWall', id: WALL, at: [0, 0, 0], size: [5, 0.2, 3] },
        { ifcClass: 'IfcSlab', id: SLAB, at: [0, 0, -0.3], size: [8, 8, 0.3] },
      ]),
    }),
    uploadModel(page, EDITOR, {
      name: beamsName,
      ifc: boxesIfc([{ ifcClass: 'IfcBeam', id: BEAM, at: [1, 0, 2], size: [0.3, 4, 0.3] }]),
    }),
  ]);
  const guestContext = await browser.newContext();

  try {
    await startLiveMap(page, combinedName);
    const saved = await page.request.put(`/tiles/v1/combined-models/${crypto.randomUUID()}`, {
      headers: editorHeaders(EDITOR),
      data: { name: combinedName, modelIds: [wallsId, beamsId] },
    });
    expect(saved.status()).toBe(204);
    await openTool(page, 'Data', 'Model Elements');
    const panel = page.getByTestId('element-panel');
    await panel.getByRole('combobox', { name: 'Combined model' }).click();
    await page.getByRole('option', { name: combinedName }).click();
    await expect.poll(() => layerIds(page), { timeout: 60_000 }).toEqual([wallsId, beamsId].sort());

    await panel.getByRole('tab', { name: 'Clashes' }).click();
    await panel.getByRole('button', { name: 'New clash test' }).click();
    const editor = panel.getByTestId('clash-test-editor');
    await editor.getByLabel('Name', { exact: true }).fill('Walls and beams');
    await expect(editor.getByRole('combobox', { name: 'Model' }).first()).toHaveValue(wallsName);
    await expect(editor.getByRole('combobox', { name: 'Model' }).last()).toHaveValue(beamsName);
    await editor.getByRole('button', { name: 'Save' }).click();
    await panel.getByRole('button', { name: 'Run', exact: true }).click();
    await expect(panel.getByTestId('clash-counts')).toHaveText('1 open, 0 accepted', { timeout: 60_000 });
    await panel.getByTestId(`clash-${WALL} ${BEAM}`).click();
    await expect.poll(async () => (await featureColors(page, wallsId))[WALL], { timeout: 60_000 }).toBe('#f76707');
    await expect.poll(async () => (await featureColors(page, beamsId))[BEAM], { timeout: 60_000 }).toBe('#1c7ed6');
    expect((await featureColors(page, wallsId))[SLAB]).toHaveLength(9);
    await page.screenshot({ path: testInfo.outputPath('clash.png') });
    await panel.getByRole('button', { name: 'Create issue' }).click();
    await expect(panel.getByTestId('clash-notice')).toContainText(`in the Issues tab of ${wallsName}`);

    await panel.getByRole('tab', { name: 'Schedule' }).click();
    await expect.poll(async () => (await featureColors(page, beamsId))[BEAM], { timeout: 60_000 }).toBe('#ffffff');
    await panel.locator('input[type="file"]').setInputFiles({
      name: 'building.xer', mimeType: 'application/octet-stream', buffer: Buffer.from(SCHEDULE),
    });
    await panel.getByRole('button', { name: 'Link elements' }).click();
    for (const [task, ifcClass] of [['W Walls', 'IfcWall'], ['B Beams', 'IfcBeam']]) {
      await panel.getByRole('combobox', { name: 'Task', exact: true }).click();
      await page.getByRole('option', { name: task }).click();
      await panel.getByRole('combobox', { name: 'Values' }).click();
      await page.getByRole('option', { name: ifcClass, exact: true }).click();
      await panel.getByRole('button', { name: 'Add link' }).click();
    }
    await panel.getByRole('button', { name: 'Save' }).click();
    const date = panel.getByRole('slider', { name: 'Date' });
    await date.press('Home');
    const wallAndBeam = async () => [
      ...(await shownElements(page, wallsId, WALL)),
      ...(await shownElements(page, beamsId, BEAM)),
    ];
    await expect.poll(wallAndBeam, { timeout: 60_000 }).toEqual([false, false]);
    expect(await shownElements(page, wallsId, SLAB)).toEqual([true]);
    for (let day = 0; day < 8; day += 1) await date.press('ArrowRight');
    await expect(panel.getByTestId('schedule-date')).toHaveText('8 Mar 2027');
    await expect.poll(wallAndBeam, { timeout: 60_000 }).toEqual([true, true]);
    expect((await featureColors(page, beamsId))[BEAM]).toBe('#f08c00');
    expect((await featureColors(page, wallsId))[WALL]).toBe('#ffffff');
    await page.screenshot({ path: testInfo.outputPath('schedule.png') });

    const guest = await openAsGuest(page, guestContext);
    await expect.poll(() => layerIds(guest), { timeout: 60_000 }).toEqual([wallsId, beamsId].sort());
    const guestPanel = await openGuestPanel(guest);
    await openCombinedAsGuest(guest, guestPanel, combinedName);
    await guestPanel.getByRole('tab', { name: 'Clashes' }).click();
    await expect(guestPanel.getByTestId('clash-counts')).toHaveText('1 open, 0 accepted');
    await guestPanel.getByTestId(`clash-${WALL} ${BEAM}`).click();
    await expect.poll(async () => (await featureColors(guest, wallsId))[WALL], { timeout: 60_000 }).toBe('#f76707');
    await expect.poll(async () => (await featureColors(guest, beamsId))[BEAM], { timeout: 60_000 }).toBe('#1c7ed6');
    for (const name of ['New clash test', 'Run', 'Accept', 'Create issue']) {
      await expect(guestPanel.getByRole('button', { name, exact: true })).toHaveCount(0);
    }
    await guest.screenshot({ path: testInfo.outputPath('guest-clash.png') });
    await guestPanel.getByRole('tab', { name: 'Schedule' }).click();
    await expect(guestPanel.getByTestId('schedule-file')).toHaveText('building.xer, 2 tasks');
    await expect(guestPanel.getByRole('button', { name: 'Link elements' })).toHaveCount(0);
    await guestPanel.getByRole('slider', { name: 'Date' }).press('Home');
    await expect.poll(async () => [
      ...(await shownElements(guest, wallsId, WALL)),
      ...(await shownElements(guest, beamsId, BEAM)),
    ], { timeout: 60_000 }).toEqual([false, false]);
    await expect(guestPanel.getByTestId('elements-error')).toHaveCount(0);
    await guest.screenshot({ path: testInfo.outputPath('guest-schedule.png') });
  } finally {
    await guestContext.close();
    for (const id of [wallsId, beamsId]) await page.request.delete(`${ASSETS}/${id}`, { headers: editorHeaders(EDITOR) });
  }
});
