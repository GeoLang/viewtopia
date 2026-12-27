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
  pickPoint,
  uploadModel,
  waitForTileset,
} from './model-helpers';
import { PANEL } from './panel-helpers';

const EDITOR = 'model-share-link-e2e';
const PROPERTY_SET = 'Pset_SharedWithGuests';
const FIRE_RATING = 'REI60';
const SCHEDULE = [
  'ERMHDR\t20.12',
  '%T\tTASK',
  '%F\ttask_id\ttask_code\ttask_name\ttarget_start_date\ttarget_end_date',
  '%R\t1\tBox 01\tFirst box\t2027-03-01 08:00\t2027-03-05 17:00',
  `%R\t2\t${FIRE_RATING}\tAll boxes\t2027-03-08 08:00\t2027-03-12 17:00`,
  '%E',
].join('\r\n');

function withPropertySetAndMaterial(ifc) {
  const elements = [...ifc.matchAll(/^(#\d+)= IFCBUILDINGELEMENTPROXY\(/gm)].map(([, reference]) => reference);
  expect(elements.length).toBeGreaterThan(0);
  const lines = [
    `#9001= IFCPROPERTYSINGLEVALUE('FireRating',$,IFCLABEL('${FIRE_RATING}'),$);`,
    `#9002= IFCPROPERTYSET('0TwinPset0100000000000',$,'${PROPERTY_SET}',$,(#9001));`,
    `#9003= IFCRELDEFINESBYPROPERTIES('0TwinRel01000000000000',$,$,$,(${elements.join(',')}),#9002);`,
    `#9004= IFCMATERIAL('Concrete, C30/37',$,$);`,
    `#9005= IFCRELASSOCIATESMATERIAL('0TwinMat01000000000000',$,$,$,(${elements.join(',')}),#9004);`,
  ];
  return ifc.replace('ENDSEC;\nEND-ISO', `${lines.join('\n')}\nENDSEC;\nEND-ISO`);
}

function csvColumnSum(csv, columnFromEnd) {
  const rows = csv.trimEnd().split('\r\n').slice(1);
  return rows.reduce((sum, row) => sum + Number(row.split(',').at(columnFromEnd)), 0);
}

async function uploadCarbonFactors(page, panel) {
  const downloading = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Download carbon factors' }).click();
  const empty = await readFile(await (await downloading).path(), 'utf8');
  const [header, ...materials] = empty.trimEnd().split('\r\n');
  expect(materials.length).toBeGreaterThan(0);
  const filled = [header, ...materials.map((row, index) => `${row}${(index + 1) * 100}`)].join('\r\n');
  await panel
    .getByTestId('carbon-factors')
    .locator('input[type="file"]')
    .setInputFiles({ name: 'carbon-factors.csv', mimeType: 'text/csv', buffer: Buffer.from(filled) });
  await expect(panel.getByTestId('carbon-factors-notice')).toContainText(
    `${materials.length} of the ${materials.length} materials`,
  );
}

test.describe.configure({ mode: 'parallel' });

for (const shape of ['full page', 'embed']) {
  test(`a guest on a share link reads the model's tree, properties and quantities, ${shape}`, async ({ page, browser }, testInfo) => {
    test.setTimeout(300_000);
    await openViewer(page, EDITOR);
    allowConsoleError(page, /Failed to load resource.*\/(assets|terrain\/bundles)\//);
    const documentName = `${EDITOR}-${shape}-${Date.now()}`;
    const modelName = `${documentName}.ifc`;
    const modelId = await uploadModel(page, EDITOR, { name: modelName, ifc: withPropertySetAndMaterial(await ifcFixture()) });
    const guestContext = await browser.newContext();

    try {
      await page.getByRole('button', { name: 'Live', exact: true }).click();
      await page.getByPlaceholder('New live map name…').fill(documentName);
      await page.getByTestId('start-live-session').click();
      await expect(page.getByTestId('live-document-name')).toHaveText(documentName);
      const ownerPanel = await openModelPanel(page, { id: modelId, name: modelName });
      // cesium draws about one frame a second in software, and every click waits for several frames
      await page.getByRole('tab', { name: 'Map', exact: true }).click();
      await page.getByRole('tab', { name: '2D Map' }).click();
      await ownerPanel.getByRole('tab', { name: 'Quantities' }).click();
      await ownerPanel.getByRole('button', { name: 'New grouping' }).click();
      await ownerPanel.getByLabel('Name', { exact: true }).fill('By class');
      await ownerPanel.getByRole('button', { name: 'One group per value' }).click();
      await ownerPanel.getByRole('button', { name: 'Save' }).click();
      await uploadCarbonFactors(page, ownerPanel);
      await expect(ownerPanel.getByTestId('quantities-carbon-share')).toBeVisible();
      const ownerTotals = await ownerPanel.getByTestId('quantity-table').innerText();
      expect(ownerTotals).toMatch(/Total\s+[1-9][\d,]*\s+(?!0\.00)[\d,]+\.\d\d\s+[1-9][\d,]*\s*$/);
      const csvLink = await ownerPanel.getByLabel('CSV link', { exact: true }).inputValue();
      const csv = await (await page.request.get(csvLink, { headers: editorHeaders(EDITOR) })).text();
      const [shownCubicMetres, shownKgCo2e] = ownerTotals
        .trim()
        .split(/\s+/)
        .slice(-2)
        .map((text) => Number(text.replaceAll(',', '')));
      expect(Math.abs(csvColumnSum(csv, -2) - shownCubicMetres)).toBeLessThan(0.01);
      expect(Math.abs(csvColumnSum(csv, -1) - shownKgCo2e)).toBeLessThan(1);

      await ownerPanel.getByRole('tab', { name: 'Schedule' }).click();
      await ownerPanel
        .getByTestId('model-schedule')
        .locator('input[type="file"]')
        .setInputFiles({ name: 'boxes.xer', mimeType: 'application/octet-stream', buffer: Buffer.from(SCHEDULE) });
      await expect(ownerPanel.getByTestId('schedule-file')).toHaveText('boxes.xer, 2 tasks');
      await ownerPanel.getByRole('button', { name: 'Link elements' }).click();
      await ownerPanel.getByRole('textbox', { name: 'Property with the task code' }).click();
      await page.getByRole('option', { name: `${PROPERTY_SET}.FireRating` }).click();
      await ownerPanel.getByRole('button', { name: 'Save' }).click();
      await expect(ownerPanel.getByTestId(`schedule-task-${FIRE_RATING}`)).toContainText('12 elements');

      await page.getByRole('button', { name: 'Share this live map' }).click();
      await page.getByTestId('create-share-link').click();
      const viewLink = await page.getByTestId('share-link').inputValue();
      const embedSnippet = await page.getByTestId('embed-snippet').inputValue();
      const link = shape === 'embed' ? /src="([^"]+)"/.exec(embedSnippet)[1] : viewLink;

      const guest = await guestContext.newPage();
      await serveBasemapsLocally(guest);
      const elementRequests = [];
      guest.on('response', (response) => {
        const { pathname, searchParams } = new URL(response.url());
        if (!pathname.startsWith('/v1/assets/')) return;
        elementRequests.push({
          url: response.url(),
          status: response.status(),
          key: searchParams.get('tile_key'),
          authorization: response.request().headers().authorization,
        });
      });
      await guest.goto(link);
      await guest.waitForFunction(() => !!window.__viewtopiaViewer, null, { timeout: 60_000 });
      await waitForTileset(guest);

      const elementId = await clickAnElement(guest);
      const featureInfo = guest.locator(PANEL).filter({ hasText: 'Feature Info' });
      await expect(featureInfo).toContainText(elementId);
      await featureInfo.getByRole('button', { name: 'Model tree and properties' }).click();

      const model = guest.getByTestId('element-panel');
      await expect(model.getByTestId(`element-row-${elementId}`)).toBeVisible();
      await expect(model.getByTestId(`element-property-set-${PROPERTY_SET}`)).toContainText(FIRE_RATING);
      await expect(model.getByRole('tab')).toHaveText(['Elements', 'Quantities', 'Clashes', 'Schedule']);
      await expect(model.getByTestId('elements-error')).toHaveCount(0);
      await model.getByRole('tab', { name: 'Quantities' }).click();
      expect(await model.getByTestId('quantity-table').innerText()).toBe(ownerTotals);
      await expect(model.getByRole('button', { name: 'New grouping' })).toHaveCount(0);
      await expect(model.getByTestId('carbon-factors')).toHaveCount(0);
      await guest.screenshot({ path: testInfo.outputPath('guest.png') });

      await model.getByRole('tab', { name: 'Schedule' }).click();
      await expect(model.getByRole('button', { name: 'Replace schedule' })).toHaveCount(0);
      const date = model.getByRole('slider', { name: 'Date' });
      await date.press('Home');
      await expect(model.getByTestId('schedule-counts')).toContainText('Not started: 12');
      await expect.poll(() => pickPoint(guest), { timeout: 30_000 }).toBeNull();
      await guest.screenshot({ path: testInfo.outputPath('guest-before-the-build.png') });
      await model.getByRole('button', { name: 'Play' }).click();
      await expect(model.getByTestId('schedule-counts')).toContainText('Finished: 12', { timeout: 60_000 });
      await expect.poll(async () => (await pickPoint(guest)) !== null, { timeout: 30_000 }).toBe(true);
      expect(elementRequests.length).toBeGreaterThan(0);
      expect(elementRequests.filter(({ status, authorization }) => status !== 200 || authorization)).toEqual([]);

      const [{ url, key }] = elementRequests;
      expect((await guest.request.get(url)).status()).toBe(200);
      expect((await guest.request.get(url.replace(key, 'f'.repeat(key.length)))).status()).toBe(401);

      await model.getByRole('button', { name: 'Close panel' }).click();
      await clickAnElement(guest);
      await expect(featureInfo).toBeVisible();

      const replaced = await page.request.post(`${ASSETS}/${modelId}/tile-key`, { headers: editorHeaders(EDITOR) });
      expect(replaced.status()).toBe(200);
      expect((await guest.request.get(url)).status()).toBe(401);
      await featureInfo.getByRole('button', { name: 'Model tree and properties' }).click();
      await expect(model.getByTestId('elements-error')).toHaveText('Sign in to browse the elements of this model.');
    } finally {
      await guestContext.close();
      await page.request.delete(`${ASSETS}/${modelId}`, { headers: editorHeaders(EDITOR) });
    }
  });
}
