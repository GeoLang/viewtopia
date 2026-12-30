import { test, expect, allowConsoleError } from './console-guard';
import { ASSETS, editorHeaders, ifcFixture, openModelPanel, openViewer, uploadModel } from './model-helpers';

const EDITOR = 'model-changes-e2e';
const ADDED = '0TwinBox12000000000000';
const REMOVED = '0TwinBox01000000000000';
const RENAMED = '0TwinBox02000000000000';
const MOVED = '0TwinBox03000000000000';
const UNCHANGED = '0TwinBox04000000000000';

function withoutElement(ifc, id) {
  const lines = ifc.split('\n');
  const kept = lines.filter((line) => !line.includes(id));
  expect(kept.length).toBe(lines.length - 1);
  return kept.join('\n');
}

function replaced(ifc, before, after) {
  expect(ifc.split(before).length).toBe(2);
  return ifc.replace(before, after);
}

function shownElementColors(page) {
  return page.evaluate(() => {
    const { primitives } = window.__viewtopiaViewer.scene;
    const tilesets = [];
    const collect = (tile, colors) => {
      const count = tile.content?.featuresLength ?? 0;
      for (let index = 0; index < count; index += 1) {
        const feature = tile.content.getFeature(index);
        const id = feature.getProperty('asset_id');
        if (id && feature.show) colors[id] = feature.color.withAlpha(1).toCssHexString();
      }
      for (const child of tile.children) collect(child, colors);
    };
    for (let index = 0; index < primitives.length; index += 1) {
      const primitive = primitives.get(index);
      if (!primitive.root || !primitive.tileVisible) continue;
      const colors = {};
      collect(primitive.root, colors);
      tilesets.push(colors);
    }
    return tilesets;
  });
}

function elementsAtViewCentre(page) {
  return page.evaluate(() => {
    const { scene } = window.__viewtopiaViewer;
    const centre = { x: scene.canvas.clientWidth / 2, y: scene.canvas.clientHeight / 2 };
    return scene.drillPick(centre).map((picked) => picked.getProperty?.('asset_id'));
  });
}

test('comparing two versions colours every change and shows what was removed', async ({ page }, testInfo) => {
  test.setTimeout(300_000);
  await openViewer(page, EDITOR);
  allowConsoleError(page, /Failed to load resource.*\/(assets|terrain\/bundles)\//);
  const fixture = await ifcFixture();
  const olderIfc = withoutElement(fixture, ADDED);
  const newerIfc = replaced(
    replaced(withoutElement(fixture, REMOVED), "'Box 02'", "'Box 02 renamed'"),
    'IFCCARTESIANPOINT((10.0,0.0,0.))',
    'IFCCARTESIANPOINT((10.0,0.0,3.))',
  );
  const name = `${EDITOR}-${Date.now()}`;
  const uploaded = [];

  try {
    const olderId = await uploadModel(page, EDITOR, { name: `${name}-1.ifc`, ifc: olderIfc });
    uploaded.push(olderId);
    const newerName = `${name}-2.ifc`;
    const newerId = await uploadModel(page, EDITOR, { name: newerName, ifc: newerIfc, baseAssetId: olderId });
    uploaded.push(newerId);

    const elements = await openModelPanel(page, { id: newerId, name: newerName });
    await elements.getByRole('tab', { name: 'Versions' }).click();
    await elements.getByRole('button', { name: 'Compare' }).click();
    await expect(elements.getByTestId('change-summary')).toHaveText('1 added, 1 removed, 2 changed, 9 unchanged.');
    await expect(elements.getByTestId('change-colors')).toHaveAttribute('data-state', 'shown');

    await elements.getByTestId(`change-${REMOVED}`).click();
    await expect
      .poll(() => shownElementColors(page), { timeout: 60_000 })
      .toEqual([
        expect.objectContaining({
          [ADDED]: '#2f9e44',
          [MOVED]: '#f08c00',
          [RENAMED]: '#4c6ef5',
          [UNCHANGED]: '#ffffff',
        }),
        { [REMOVED]: '#e03131' },
      ]);
    await expect.poll(() => elementsAtViewCentre(page), { timeout: 30_000 }).toContain(REMOVED);
    await page.screenshot({ path: testInfo.outputPath('changes.png') });

    await elements.getByRole('switch', { name: 'Colour the changes in the model' }).click();
    await expect.poll(async () => (await shownElementColors(page)).length).toBe(1);
  } finally {
    for (const id of uploaded.reverse()) {
      await page.request.delete(`${ASSETS}/${id}`, { headers: editorHeaders(EDITOR) });
    }
  }
});
