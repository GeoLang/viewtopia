import { readFile } from 'node:fs/promises';
import { test, expect, allowConsoleError } from './console-guard';
import {
  ASSETS,
  clickAnElement,
  editorHeaders,
  openModelPanel,
  openViewer,
  uploadModel,
  waitForTileset,
} from './model-helpers';

const EDITOR = 'model-dgn-e2e';

const fixture = (name) => readFile(new URL(`./fixtures/${name}`, import.meta.url));

test('a DGN file opens with its levels, and a changed save is its next version', async ({ page }, testInfo) => {
  test.setTimeout(300_000);
  await openViewer(page, EDITOR);
  allowConsoleError(page, /Failed to load resource.*\/(assets|terrain\/bundles)\//);
  const headers = editorHeaders(EDITOR);
  const name = `${EDITOR}-${Date.now()}`;
  const id = await uploadModel(page, EDITOR, { name: `${name}.dgn`, ifc: await fixture('building-1.dgn') });
  const uploaded = [id];

  try {
    const model = await openModelPanel(page, { id, name: `${name}.dgn` });
    await expect(model.getByTestId('elements-converted')).toContainText('Converted from a DGN file');
    await expect(model.getByRole('tab')).toHaveText(['Elements', 'Schedule', 'Issues', 'Versions']);
    await waitForTileset(page);
    const elementId = await clickAnElement(page);
    await expect(model.getByTestId(`element-row-${elementId}`)).toBeVisible();
    await expect(model.getByTestId('element-properties')).toContainText('Walls');
    await page.screenshot({ path: testInfo.outputPath('dgn.png') });

    await model.getByRole('tab', { name: 'Versions' }).click();
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      model.getByRole('button', { name: 'Upload new version' }).click(),
    ]);
    const answered = page.waitForResponse(
      (response) => response.url().endsWith(ASSETS) && response.request().method() === 'POST',
    );
    await chooser.setFiles({
      name: `${name}-2.dgn`,
      mimeType: 'application/octet-stream',
      buffer: await fixture('building-2.dgn'),
    });
    const answer = await answered;
    expect(answer.status()).toBe(201);
    const version = await answer.json();
    uploaded.push(version.id);
    await expect(model.getByTestId('version-notice')).toContainText('is the next version of this model');
    await expect
      .poll(async () => (await (await page.request.get(`${ASSETS}/${version.id}`, { headers })).json()).status, {
        timeout: 120_000,
      })
      .toBe('ready');

    await model.getByRole('button', { name: 'Refresh' }).click();
    await model.getByRole('button', { name: 'Compare' }).click();
    await expect(model.getByTestId('change-summary')).toHaveText('1 added, 0 removed, 1 changed, 3 unchanged.');
  } finally {
    for (const assetId of uploaded) await page.request.delete(`${ASSETS}/${assetId}`, { headers });
  }
});
