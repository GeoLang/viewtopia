import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect } from './console-guard';
import { PANEL, openTool } from './panel-helpers';
import { mintToken } from '../../scripts/platform-token.mjs';

export const ASSETS = '/tiles/v1/assets';
const IFC_FIXTURE = fileURLToPath(new URL('./fixtures/twin_boxes.ifc', import.meta.url));
const TILING_TIMEOUT_MS = 150_000;

const editorToken = (editor) => mintToken({ role: 'editor', sub: editor });

export const editorHeaders = (editor) => ({ Authorization: `Bearer ${editorToken(editor)}` });

export const ifcFixture = () => readFile(IFC_FIXTURE, 'utf8');

export async function openViewer(page, editor) {
  await page.addInitScript(
    (session) => {
      localStorage.setItem('viewtopia-tour-done', '1');
      localStorage.setItem('viewtopia-first-run', 'dismissed');
      localStorage.setItem('viewtopia_auth', JSON.stringify(session));
      localStorage.setItem('viewtopia-app', JSON.stringify({ state: { renderer: 'cesium' }, version: 0 }));
    },
    { user: { name: editor }, token: editorToken(editor) },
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

export async function openModelPanel(page, { id, name }) {
  const assets = await openPanel(page, 'Assets', 'Upload and tile');
  await assets.getByTestId(`assets-row-${id}`).getByRole('button', { name: `Add ${name} to globe` }).click();
  return openPanel(page, 'Model Elements', name);
}

export async function uploadModel(page, editor, { name, ifc, baseAssetId }) {
  const headers = editorHeaders(editor);
  const answer = await page.request.post(ASSETS, {
    headers,
    multipart: {
      longitude: '12.35',
      latitude: '45.45',
      ...(baseAssetId === undefined ? {} : { base_asset_id: baseAssetId }),
      file: { name, mimeType: 'application/octet-stream', buffer: Buffer.from(ifc) },
    },
  });
  expect(answer.status(), await answer.text()).toBe(201);
  const { id } = await answer.json();
  await expect
    .poll(async () => (await (await page.request.get(`${ASSETS}/${id}`, { headers })).json()).status, {
      timeout: TILING_TIMEOUT_MS,
    })
    .toBe('ready');
  return id;
}
