import { test, expect, allowConsoleError } from './console-guard';
import { ASSETS, boxesIfc, editorHeaders, openModelPanel, openViewer, uploadModel, waitForTileset } from './model-helpers';

const EDITOR = 'model-clashes-e2e';
const FIRST_CLASS = 'IfcWall';

const CLASHING_IFC = boxesIfc([
  { ifcClass: 'IfcWall', id: '0clashwall000000000000', at: [0, 0, 0], size: [5, 0.2, 3] },
  { ifcClass: 'IfcSlab', id: '0clashslab000000000000', at: [0, 0, -0.3], size: [8, 8, 0.3] },
  { ifcClass: 'IfcBeam', id: '0clashbeam000000000000', at: [1, 0, 2], size: [0.3, 4, 0.3] },
  { ifcClass: 'IfcColumn', id: '0clashcolumn0000000000', at: [0, 0.33, 0.5], size: [0.4, 0.4, 2] },
]);

test('a clash test finds a pair, which becomes an issue and is closed', async ({ page }, testInfo) => {
  test.setTimeout(300_000);
  await openViewer(page, EDITOR);
  allowConsoleError(page, /Failed to load resource.*\/(assets|terrain\/bundles)\//);
  const modelName = `${EDITOR}-${Date.now()}.ifc`;
  const modelId = await uploadModel(page, EDITOR, { name: modelName, ifc: CLASHING_IFC });

  try {
    const panel = await openModelPanel(page, { id: modelId, name: modelName });
    await waitForTileset(page);
    await panel.getByRole('tab', { name: 'Clashes' }).click();
    await panel.getByRole('button', { name: 'New clash test' }).click();
    const editor = panel.getByTestId('clash-test-editor');
    await editor.getByLabel('Name', { exact: true }).fill('First set against everything');
    await editor.getByRole('combobox', { name: 'Values' }).first().click();
    await page.getByRole('option', { name: FIRST_CLASS, exact: true }).click();
    await editor.getByLabel('Gap smaller than, mm').fill('50');
    await editor.getByRole('button', { name: 'Save' }).click();
    await panel.getByRole('button', { name: 'Run', exact: true }).click();
    const counts = panel.getByTestId('clash-counts');
    await expect(counts).toHaveText('2 open, 0 accepted', { timeout: 60_000 });

    const worst = panel.getByTestId('clash-list').getByTestId(/^clash-\S+ \S+$/).first();
    await expect(worst).toContainText('overlap 200 mm');
    await worst.click();
    const createIssue = panel.getByRole('button', { name: 'Create issue' });
    await expect(createIssue).toBeVisible();
    const metresToModel = () =>
      page.evaluate(() => {
        const viewer = window.__viewtopiaViewer;
        const { primitives, camera } = viewer.scene;
        for (let index = 0; index < primitives.length; index += 1) {
          const { root } = primitives.get(index);
          if (!root) continue;
          const { center } = root.boundingSphere;
          return Math.hypot(...['x', 'y', 'z'].map((axis) => center[axis] - camera.positionWC[axis]));
        }
        return null;
      });
    await expect.poll(metresToModel, { timeout: 30_000 }).toBeLessThan(15);
    await page.screenshot({ path: testInfo.outputPath('clash.png') });

    await createIssue.click();
    await expect(panel.getByTestId('clash-notice')).toContainText('in the Issues tab');
    await panel.getByRole('button', { name: 'Accept' }).click();
    await expect(counts).toHaveText('1 open, 1 accepted');

    await panel.getByRole('tab', { name: 'Issues' }).click();
    await panel.getByTestId('bcf-topics').getByRole('button').first().click();
    const detail = panel.getByTestId('bcf-topic-detail');
    await expect(detail).toContainText('Clash, Open');
    await expect(panel.getByTestId('bcf-restored')).toContainText('2 selected');
    await detail.getByRole('button', { name: 'Edit' }).click();
    const form = panel.getByTestId('bcf-topic-form');
    await form.getByRole('combobox', { name: 'Status' }).fill('Closed');
    await form.getByRole('button', { name: 'Save topic' }).click();
    await expect(detail).toContainText('Clash, Closed');
  } finally {
    await page.request.delete(`${ASSETS}/${modelId}`, { headers: editorHeaders(EDITOR) });
  }
});
