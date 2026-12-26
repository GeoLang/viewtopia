import { test, expect, allowConsoleError } from './console-guard';
import { serveBasemapsLocally } from './local-basemap';
import {
  ASSETS,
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

function withPropertySet(ifc) {
  const elements = [...ifc.matchAll(/^(#\d+)= IFCBUILDINGELEMENTPROXY\(/gm)].map(([, reference]) => reference);
  expect(elements.length).toBeGreaterThan(0);
  const lines = [
    `#9001= IFCPROPERTYSINGLEVALUE('FireRating',$,IFCLABEL('${FIRE_RATING}'),$);`,
    `#9002= IFCPROPERTYSET('0TwinPset0100000000000',$,'${PROPERTY_SET}',$,(#9001));`,
    `#9003= IFCRELDEFINESBYPROPERTIES('0TwinRel01000000000000',$,$,$,(${elements.join(',')}),#9002);`,
  ];
  return ifc.replace('ENDSEC;\nEND-ISO', `${lines.join('\n')}\nENDSEC;\nEND-ISO`);
}

async function clickAnElement(page) {
  let point = null;
  await expect
    .poll(
      async () => {
        point = await pickPoint(page);
        return point !== null;
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  await page.mouse.click(point.x, point.y);
  return point.assetId;
}

test.describe.configure({ mode: 'parallel' });

for (const shape of ['full page', 'embed']) {
  test(`a guest on a share link reads the model's tree, properties and quantities, ${shape}`, async ({ page, browser }, testInfo) => {
    test.setTimeout(300_000);
    await openViewer(page, EDITOR);
    allowConsoleError(page, /Failed to load resource.*\/(assets|terrain\/bundles)\//);
    const documentName = `${EDITOR}-${shape}-${Date.now()}`;
    const modelName = `${documentName}.ifc`;
    const modelId = await uploadModel(page, EDITOR, { name: modelName, ifc: withPropertySet(await ifcFixture()) });
    const guestContext = await browser.newContext();

    try {
      await page.getByRole('button', { name: 'Live', exact: true }).click();
      await page.getByPlaceholder('New live map name…').fill(documentName);
      await page.getByTestId('start-live-session').click();
      await expect(page.getByTestId('live-document-name')).toHaveText(documentName);
      const ownerPanel = await openModelPanel(page, { id: modelId, name: modelName });
      await ownerPanel.getByRole('tab', { name: 'Quantities' }).click();
      await ownerPanel.getByRole('button', { name: 'New grouping' }).click();
      await ownerPanel.getByLabel('Name', { exact: true }).fill('By class');
      await ownerPanel.getByRole('button', { name: 'One group per value' }).click();
      await ownerPanel.getByRole('button', { name: 'Save' }).click();
      const ownerTotals = await ownerPanel.getByTestId('quantity-table').innerText();
      expect(ownerTotals).toMatch(/Total\s+[1-9][\d,]*\s+(?!0\.00)[\d,]+\.\d\d/);
      const csvLink = await ownerPanel.getByLabel('CSV link', { exact: true }).inputValue();
      const csv = await (await page.request.get(csvLink, { headers: editorHeaders(EDITOR) })).text();
      const csvCubicMetres = csv
        .trimEnd()
        .split('\r\n')
        .slice(1)
        .reduce((sum, row) => sum + Number(row.split(',').at(-1)), 0);
      const shownCubicMetres = Number(ownerTotals.trim().split(/\s+/).at(-1).replaceAll(',', ''));
      expect(Math.abs(csvCubicMetres - shownCubicMetres)).toBeLessThan(0.01);
      await waitForTileset(page);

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
      await expect(model.getByRole('tab')).toHaveText(['Elements', 'Quantities']);
      await expect(model.getByTestId('elements-error')).toHaveCount(0);
      await model.getByRole('tab', { name: 'Quantities' }).click();
      expect(await model.getByTestId('quantity-table').innerText()).toBe(ownerTotals);
      await expect(model.getByRole('button', { name: 'New grouping' })).toHaveCount(0);
      await guest.screenshot({ path: testInfo.outputPath('guest.png') });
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
