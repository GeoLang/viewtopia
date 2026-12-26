import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { unzipSync, strFromU8 } from 'fflate';
import { test, expect, allowConsoleError } from './console-guard';
import { PANEL, openTool } from './panel-helpers';
import { mintToken } from '../../scripts/platform-token.mjs';

const EDITOR = 'model-issues-e2e';
const COLLEAGUE = 'grace@example.test';
const ASSETS = '/tiles/v1/assets';
const IFC_FIXTURE = fileURLToPath(new URL('./fixtures/twin_boxes.ifc', import.meta.url));
const PHOTO_FIXTURE = fileURLToPath(new URL('./fixtures/assets_orthophoto.png', import.meta.url));
const TILING_TIMEOUT_MS = 150_000;

const token = () => mintToken({ role: 'editor', sub: EDITOR });
const headers = () => ({ Authorization: `Bearer ${token()}` });

async function openViewer(page) {
  await page.addInitScript(
    (session) => {
      localStorage.setItem('viewtopia-tour-done', '1');
      localStorage.setItem('viewtopia-first-run', 'dismissed');
      localStorage.setItem('viewtopia_auth', JSON.stringify(session));
      localStorage.setItem('viewtopia-app', JSON.stringify({ state: { renderer: 'cesium' }, version: 0 }));
    },
    { user: { name: EDITOR }, token: token() },
  );
  await page.goto('/');
  await page.waitForFunction(() => !!window.__viewtopiaViewer, null, { timeout: 60_000 });
}

async function openPanel(page, tool, text) {
  await openTool(page, 'Data', tool);
  const panel = page.locator(PANEL).filter({ hasText: text });
  await expect(panel).toHaveCount(1);
  return panel;
}

async function uploadModel(page, name) {
  const answer = await page.request.post(ASSETS, {
    headers: headers(),
    multipart: {
      longitude: '12.35',
      latitude: '45.45',
      file: { name, mimeType: 'application/octet-stream', buffer: await readFile(IFC_FIXTURE) },
    },
  });
  expect(answer.status(), await answer.text()).toBe(201);
  const { id } = await answer.json();
  await expect
    .poll(async () => (await (await page.request.get(`${ASSETS}/${id}`, { headers: headers() })).json()).status, {
      timeout: TILING_TIMEOUT_MS,
    })
    .toBe('ready');
  return id;
}

async function downloadedBytes(page, press) {
  const downloading = page.waitForEvent('download');
  await press();
  const download = await downloading;
  return { name: download.suggestedFilename(), bytes: await readFile(await download.path()) };
}

test('an issue on a model is assigned, gets a photo, is closed and leaves as BCF', async ({ page }) => {
  test.setTimeout(300_000);
  await openViewer(page);
  allowConsoleError(page, /Failed to load resource.*\/(assets|terrain\/bundles)\//);
  const modelName = `${EDITOR}-${Date.now()}.ifc`;
  const modelId = await uploadModel(page, modelName);
  const photo = await readFile(PHOTO_FIXTURE);

  try {
    const assets = await openPanel(page, 'Assets', 'Upload and tile');
    await assets
      .getByTestId(`assets-row-${modelId}`)
      .getByRole('button', { name: `Add ${modelName} to globe` })
      .click();
    const elements = await openPanel(page, 'Model Elements', modelName);
    await elements.getByRole('tab', { name: 'Issues' }).click();

    await elements.getByRole('button', { name: 'New topic' }).click();
    const form = elements.getByTestId('bcf-topic-form');
    await form.getByLabel('Title').fill('Crack in the east wall');
    await form.getByRole('textbox', { name: 'Type' }).fill('DEFECT');
    await form.getByRole('textbox', { name: 'Status' }).fill('OPEN');
    await form.getByRole('textbox', { name: 'Assigned to' }).fill(COLLEAGUE);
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
    await form.getByRole('textbox', { name: 'Status' }).fill('CLOSED');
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
    await page.request.delete(`${ASSETS}/${modelId}`, { headers: headers() });
  }
});
