import { mkdir, readFile, readdir, truncate, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { unzipSync } from 'fflate';
import { test, expect } from './console-guard';
import { serveEmptyServices } from './terrain-heights';

const FIXTURE = new URL('../fixtures/geodatabase/fixture.gdb.zip', import.meta.url).pathname;

const connection = (dataset) => ({ workspaceConnectionString: 'DATABASE=..\\town.gdb', workspaceFactory: 'FileGDB', dataset });
const cimLayer = (dataset, color) => ({
  type: 'CIMFeatureLayer',
  name: dataset === 'roads' ? 'Main roads' : 'Land parcels',
  uRI: `CIMPATH=${dataset}.json`,
  visibility: true,
  featureTable: { dataConnection: connection(dataset) },
  renderer: {
    type: 'CIMSimpleRenderer',
    symbol: { symbol: { type: 'CIMLineSymbol', symbolLayers: [{ type: 'CIMSolidStroke', width: 3, color: { type: 'CIMRGBColor', values: color } }] } },
  },
});
const LAYERS = [cimLayer('roads', [255, 0, 0, 100]), cimLayer('parcels', [0, 0, 255, 100])];
const PROJECT = JSON.stringify({
  type: 'CIMMapDocument',
  version: '3.6.0',
  mapDefinition: { name: 'Town', layers: LAYERS.map(({ uRI }) => uRI) },
  layerDefinitions: LAYERS,
});

async function dropFolder(page, folder) {
  await serveEmptyServices(page);
  await page.goto('/');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
  const browser = await page.context().newCDPSession(page);
  const data = { items: [], files: [folder], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await browser.send('Input.dispatchDragEvent', { type, x: 640, y: 400, data });
}

async function unpackGeodatabase(target) {
  for (const [path, bytes] of Object.entries(unzipSync(await readFile(FIXTURE)))) {
    if (path.endsWith('/')) continue;
    const file = `${target}/${path.split('/')[1]}`;
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, bytes);
  }
}

const uploadsOf = (page) => {
  const uploads = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('geodatabases')) uploads.push(request.url());
  });
  return uploads;
};

test('a dropped .gdb folder is read in the browser and drawn', async ({ page }, testInfo) => {
  const uploads = uploadsOf(page);
  const folder = testInfo.outputPath('town.gdb');
  await unpackGeodatabase(folder);
  await dropFolder(page, folder);

  const card = page.locator('[data-map-card]');
  await expect(card.getByText('parcels', { exact: true })).toBeVisible({ timeout: 30000 });
  await expect(card.getByText('roads', { exact: true })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => window.__viewtopiaMap.getCenter().toArray().map((degrees) => Number(degrees.toFixed(1)))))
    .toEqual([9, 45.2]);
  expect(uploads).toEqual([]);
});

test('a large geodatabase opens only the chosen layers', async ({ page }, testInfo) => {
  const folder = testInfo.outputPath('town.gdb');
  await unpackGeodatabase(folder);
  const tables = (await readdir(folder)).filter((name) => name.endsWith('.gdbtable')).sort();
  await truncate(`${folder}/${tables.at(-1)}`, 60 * 2 ** 20);
  await dropFolder(page, folder);

  const dialog = page.getByRole('dialog', { name: 'Layers of town' });
  await expect(dialog.getByText('60.0 MB')).toBeVisible({ timeout: 30000 });
  await expect(dialog.getByRole('button', { name: 'Open' })).toBeDisabled();
  await dialog.getByRole('checkbox', { name: 'All layers' }).check();
  await expect(dialog.getByRole('button', { name: 'Open 2 of 2' })).toBeEnabled();
  await dialog.getByRole('checkbox', { name: 'parcels' }).uncheck();
  await dialog.getByRole('button', { name: 'Open 1 of 2, 60.0 MB' }).click();
  await expect(dialog).toBeHidden({ timeout: 30000 });
  const card = page.locator('[data-map-card]');
  await expect(card.getByText('roads', { exact: true })).toBeVisible();
  await expect(card.getByText('parcels', { exact: true })).toHaveCount(0);
});

test('an ArcGIS project reads its geodatabase without an account', async ({ page }, testInfo) => {
  const uploads = uploadsOf(page);
  const folder = testInfo.outputPath('project');
  await unpackGeodatabase(`${folder}/town.gdb`);
  await writeFile(`${folder}/town.mapx`, PROJECT);
  await dropFolder(page, folder);

  const report = page.getByRole('dialog', { name: 'Town' });
  await expect(report.getByText('2 of 2 layers are on the map')).toBeVisible({ timeout: 30000 });
  await expect(report).toContainText('Main roads');
  expect(uploads).toEqual([]);
});
