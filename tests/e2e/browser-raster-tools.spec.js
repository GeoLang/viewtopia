import { readFileSync } from 'node:fs';
import { test, expect } from './console-guard';
import { tiff } from './local-files';
import { MAP_CARD, openMapCardTab, openTool } from './panel-helpers';
import { serveEmptyServices, signIn } from './terrain-heights';
import { initSync, slope, writeGeotiff } from '../../src/features/rasterTools/browser/terrano-wasm/terrano_wasm';

const SERVED_OPS = readFileSync(new URL('../unit/fixtures/raster-ops.json', import.meta.url), 'utf8');

async function openPanel(page, file = tiff('mountain-utm13.tif')) {
  await page.goto('/');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
  await openTool(page, 'Analysis', 'Raster tools');
  const panel = page.getByTestId('raster-tools-panel');
  await panel.locator('input[type="file"]').first().setInputFiles(file);
  await expect(panel.getByRole('combobox', { name: 'Raster' })).toHaveValue(file.name.replace('.tif', ''));
  return panel;
}

async function choose(page, panel, label, option) {
  await panel.getByRole('combobox', { name: label }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

test('tools run on a file without an account, and one reads the result of another', async ({ page }, testInfo) => {
  const sent = [];
  await serveEmptyServices(page);
  page.on('request', (request) => {
    if (request.method() === 'POST') sent.push(request.url());
  });
  const panel = await openPanel(page);
  await expect(panel.getByTestId('raster-tools-without-account')).toContainText('need an account');

  await choose(page, panel, 'Tool', 'Slope');
  await panel.getByRole('button', { name: 'Run' }).click();
  const result = panel.getByTestId('raster-tools-result');
  await expect(result).toContainText('Slope of mountain-utm13', { timeout: 30000 });
  const download = page.waitForEvent('download');
  await result.getByRole('button', { name: 'Download GeoTIFF' }).click();
  expect((await download).suggestedFilename()).toBe('Slope of mountain-utm13.tif');

  await choose(page, panel, 'Raster', 'Slope of mountain-utm13');
  await choose(page, panel, 'Tool', 'Reclassify');
  await panel.getByLabel('From, row 1').fill('0');
  await panel.getByLabel('To, not included, row 1').fill('90');
  await panel.getByLabel('New value, row 1').fill('4');
  await panel.getByRole('button', { name: 'Run' }).click();
  // the outermost cells of 48 x 40 have no slope
  await expect(result).toContainText('Reclassify of Slope', { timeout: 30000 });
  await expect(result).toContainText('1748 m²');

  await choose(page, panel, 'Raster', 'mountain-utm13');
  await choose(page, panel, 'Tool', 'Contour lines');
  await panel.getByLabel('Height between two lines, m').fill('10');
  await panel.getByRole('button', { name: 'Run' }).click();
  await expect(result).toContainText('3 features', { timeout: 30000 });
  await openMapCardTab(page, /^Layers/);
  await expect(page.locator(MAP_CARD).getByTestId('ordered-layer')).toHaveCount(4);
  await page.screenshot({ path: testInfo.outputPath('results.png') });
  expect(sent).toEqual([]);
});

test('with an account a file is computed in the browser too, and a server tool asks for an upload', async ({ page }) => {
  const sent = [];
  await serveEmptyServices(page);
  await signIn(page, `header.${btoa(JSON.stringify({ sub: 'ada' }))}.signature`);
  await page.route('**/tiles/v1/raster-ops', (route, request) => {
    if (request.method() === 'POST') sent.push(request.postDataJSON());
    return route.fulfill({ contentType: 'application/json', body: SERVED_OPS });
  });
  await page.route('**/tiles/v1/users/me', (route) => route.fulfill({ json: { id: 'ada', role: 'editor' } }));
  const panel = await openPanel(page);
  await choose(page, panel, 'Tool', 'Ruggedness');
  await expect(panel.getByTestId('raster-tools-missing')).toHaveText('This tool runs on the server. Upload the raster to use it.');
  await expect(panel.getByRole('button', { name: 'Run' })).toBeDisabled();

  await choose(page, panel, 'Tool', 'Hillshade');
  await panel.getByRole('button', { name: 'Run' }).click();
  await expect(panel.getByTestId('raster-tools-result')).toContainText('Hillshade of mountain-utm13', { timeout: 30000 });
  expect(sent).toEqual([]);
});

test('a tall raster is computed in several workers at once, with the bytes of one', async ({ page }) => {
  initSync({ module: readFileSync(new URL('../../src/features/rasterTools/browser/terrano-wasm/terrano_wasm_bg.wasm', import.meta.url)) });
  const [width, height] = [600, 1300];
  const heights = Float64Array.from({ length: width * height }, (_, cell) => 500 + 90 * Math.sin((cell % width) / 40) * Math.cos(cell / width / 60));
  const written = (cells) => Buffer.from(writeGeotiff(cells, width, height, 32632, false, 400_000, 5_200_000, 2, 'f32', Number.NaN));
  const file = { name: 'hills.tif', mimeType: 'image/tiff', buffer: written(heights) };

  await serveEmptyServices(page);
  await page.addInitScript(() => Object.defineProperty(navigator, 'hardwareConcurrency', { value: 4 }));
  const workers = [];
  page.on('worker', (worker) => {
    if (worker.url().includes('toolWorker')) workers.push(worker);
  });
  const panel = await openPanel(page, file);
  await choose(page, panel, 'Tool', 'Slope');
  await panel.getByRole('button', { name: 'Run' }).click();
  const result = panel.getByTestId('raster-tools-result');
  await expect(result).toContainText('Slope of hills', { timeout: 30000 });
  expect(workers).toHaveLength(3);
  const download = page.waitForEvent('download');
  await result.getByRole('button', { name: 'Download GeoTIFF' }).click();
  const downloaded = readFileSync(await (await download).path());
  expect(downloaded.equals(written(slope(Float64Array.from(heights, Math.fround), width, height, 2, 'degrees')))).toBe(true);
});
