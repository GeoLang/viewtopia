import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { unzipSync, strFromU8 } from 'fflate';
import { test, expect, allowConsoleError } from './console-guard';
import { ASSETS, editorHeaders, ifcFixture, openModelPanel, openViewer, uploadModel } from './model-helpers';

const EDITOR = 'model-issues-e2e';
const COLLEAGUE = 'grace@example.test';
const PHOTO_FIXTURE = fileURLToPath(new URL('./fixtures/assets_orthophoto.png', import.meta.url));

async function downloadedBytes(page, press) {
  const downloading = page.waitForEvent('download');
  await press();
  const download = await downloading;
  return { name: download.suggestedFilename(), bytes: await readFile(await download.path()) };
}

test('an issue on a model is assigned, gets a photo, is closed and leaves as BCF', async ({ page }) => {
  test.setTimeout(300_000);
  await openViewer(page, EDITOR);
  allowConsoleError(page, /Failed to load resource.*\/(assets|terrain\/bundles)\//);
  const modelName = `${EDITOR}-${Date.now()}.ifc`;
  const modelId = await uploadModel(page, EDITOR, { name: modelName, ifc: await ifcFixture() });
  const photo = await readFile(PHOTO_FIXTURE);

  try {
    const elements = await openModelPanel(page, { id: modelId, name: modelName });
    await elements.getByRole('tab', { name: 'Issues' }).click();

    await elements.getByRole('button', { name: 'New topic' }).click();
    const form = elements.getByTestId('bcf-topic-form');
    await form.getByLabel('Title').fill('Crack in the east wall');
    await form.getByRole('combobox', { name: 'Type' }).fill('DEFECT');
    await form.getByRole('combobox', { name: 'Status' }).fill('OPEN');
    await form.getByRole('combobox', { name: 'Assigned to' }).fill(COLLEAGUE);
    await form.getByLabel('Due').fill('2027-01-15');
    await form.getByRole('button', { name: 'Save topic' }).click();
    const detail = elements.getByTestId('bcf-topic-detail');
    await expect(detail).toContainText(`assigned to ${COLLEAGUE}, due 2027-01-15`);

    await detail
      .locator('input[type="file"]')
      .setInputFiles({ name: 'east wall.png', mimeType: 'image/png', buffer: photo });
    const attached = detail.getByRole('button', { name: 'east wall.png', exact: true });
    await expect(attached).toBeVisible();
    const opened = await downloadedBytes(page, () => attached.click());
    expect(opened.name).toBe('east wall.png');
    expect(opened.bytes.equals(photo)).toBe(true);

    await detail.getByRole('button', { name: 'Edit' }).click();
    await form.getByRole('combobox', { name: 'Status' }).fill('CLOSED');
    await form.getByRole('button', { name: 'Save topic' }).click();
    await expect(detail).toContainText('DEFECT, CLOSED');
    await expect(attached).toBeVisible();

    const { bytes } = await downloadedBytes(page, () =>
      elements.getByRole('button', { name: 'Export BCF' }).click(),
    );
    const archive = unzipSync(new Uint8Array(bytes));
    const markup = Object.keys(archive).find((name) => name.endsWith('/markup.bcf'));
    expect(strFromU8(archive[markup])).toContain('TopicStatus="CLOSED"');
    expect(strFromU8(archive[markup])).toContain(`<AssignedTo>${COLLEAGUE}</AssignedTo>`);
    expect(strFromU8(archive['documents.xml'])).toContain('<Filename>east wall.png</Filename>');
    const [document] = Object.keys(archive).filter((name) => name.startsWith('Documents/'));
    expect(Buffer.from(archive[document]).equals(photo)).toBe(true);
  } finally {
    await page.request.delete(`${ASSETS}/${modelId}`, { headers: editorHeaders(EDITOR) });
  }
});
