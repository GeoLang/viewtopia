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

const EDITOR = 'model-navisworks-e2e';
const WALLS = ['0Wall10000000000000000', '0Wall20000000000000000'];

test('a Navisworks file opens with its elements, their ids and properties', async ({ page }, testInfo) => {
  test.setTimeout(300_000);
  await openViewer(page, EDITOR);
  allowConsoleError(page, /Failed to load resource.*\/(assets|terrain\/bundles)\//);
  const name = `${EDITOR}-${Date.now()}.nwc`;
  const content = await readFile(new URL('./fixtures/navisworks-walls.nwc', import.meta.url));
  const id = await uploadModel(page, EDITOR, { name, ifc: content });

  try {
    const model = await openModelPanel(page, { id, name });
    await expect(model.getByTestId('elements-converted')).toContainText('Converted from Navisworks');
    await expect(model.getByRole('tab')).toHaveText(['Elements', 'Schedule', 'Issues', 'Versions']);
    await waitForTileset(page);
    const elementId = await clickAnElement(page);
    expect(WALLS).toContain(elementId);
    await expect(model.getByTestId(`element-row-${elementId}`)).toBeVisible();
    await expect(model.getByTestId('element-properties')).toContainText('Brick 200');
    await page.screenshot({ path: testInfo.outputPath('navisworks.png') });
  } finally {
    await page.request.delete(`${ASSETS}/${id}`, { headers: editorHeaders(EDITOR) });
  }
});
