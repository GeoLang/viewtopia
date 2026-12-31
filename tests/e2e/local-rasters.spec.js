import { readFileSync } from 'node:fs';
import { test, expect } from './console-guard';
import { MAP_CARD, openMapCardTab, openTool, PANEL } from './panel-helpers';
import { serveEmptyServices } from './terrain-heights';

const fixture = (name) => readFileSync(new URL(`../fixtures/raster/${name}`, import.meta.url));

const PROJECT = `<qgis version="3.40.1"><title>Land cover</title>
<layer-tree-group><layer-tree-layer id="cover" name="Cover" checked="Qt::Checked"/></layer-tree-group>
<projectlayers><maplayer type="raster"><id>cover</id><layername>Cover</layername><provider>gdal</provider>
<datasource>./rasters/classes-albers.tif</datasource><srs><spatialrefsys><authid>EPSG:3005</authid></spatialrefsys></srs>
<pipe><rasterrenderer type="paletted" band="1" opacity="1"><colorPalette>
<paletteEntry value="1" color="#ff0000" alpha="255"/><paletteEntry value="2" color="#00ff00" alpha="255"/>
</colorPalette></rasterrenderer></pipe></maplayer></projectlayers></qgis>`;

// 650 m and 2100 m from the west edge, class 2 starts at 1400 m
const CLASS_1 = [-122.014958, 49.186195];
const CLASS_2 = [-121.995119, 49.185459];

async function openMap(page) {
  const requests = [];
  await serveEmptyServices(page);
  page.on('request', (request) => {
    if (request.method() === 'POST') requests.push(request.url());
  });
  await page.goto('/');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
  return requests;
}

async function dropFiles(page, files) {
  const drop = await page.evaluateHandle((given) => {
    const transfer = new DataTransfer();
    for (const [name, base64] of given) {
      transfer.items.add(new File([Uint8Array.from(atob(base64), (character) => character.charCodeAt(0))], name));
    }
    return transfer;
  }, files.map(([name, contents]) => [name, Buffer.from(contents).toString('base64')]));
  for (const type of ['dragenter', 'drop']) await page.dispatchEvent('body', type, { dataTransfer: drop });
}

async function openProject(page) {
  const requests = await openMap(page);
  await dropFiles(page, [['cover.qgs', PROJECT], ['classes-albers.tif', fixture('classes-albers.tif')]]);
  const report = page.getByRole('dialog', { name: 'Land cover' });
  await expect(report.getByText('1 of 1 layers are on the map')).toBeVisible({ timeout: 30000 });
  await report.getByRole('button', { name: 'Done' }).click();
  return requests;
}

const onScreen = {
  maplibre: (page, place) =>
    page.evaluate((lonLat) => {
      const { x, y } = window.__viewtopiaMap.project(lonLat);
      const { left, top } = window.__viewtopiaMap.getCanvas().getBoundingClientRect();
      return { x: left + x, y: top + y };
    }, place),
  leaflet: (page, place) =>
    page.evaluate(([lng, lat]) => {
      const map = window.__viewtopiaLeaflet;
      const { x, y } = map.latLngToContainerPoint([lat, lng]);
      const { left, top } = map.getContainer().getBoundingClientRect();
      return { x: left + x, y: top + y };
    }, place),
  cesium: (page, place) =>
    page.evaluate(([lng, lat]) => {
      const { scene, canvas } = window.__viewtopiaViewer;
      const ellipsoid = scene.globe.ellipsoid;
      const position = ellipsoid.cartographicToCartesian({ longitude: (lng * Math.PI) / 180, latitude: (lat * Math.PI) / 180, height: 0 });
      const { x, y } = scene.cartesianToCanvasCoordinates(position);
      const { left, top } = canvas.getBoundingClientRect();
      return { x: left + x, y: top + y };
    }, place),
};

async function colorAt(page, { x, y }) {
  const picture = (await page.screenshot({ clip: { x: x - 1, y: y - 1, width: 3, height: 3 } })).toString('base64');
  const [red, green, blue] = await page.evaluate(async (base64) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
    const context = new OffscreenCanvas(3, 3).getContext('2d');
    context.drawImage(bitmap, 0, 0);
    return [...context.getImageData(1, 1, 1, 1).data];
  }, picture);
  if (red > 200 && green < 60 && blue < 60) return 'red';
  if (green > 200 && red < 60 && blue < 60) return 'green';
  return `${red},${green},${blue}`;
}

const expectColor = (page, map, place, color) =>
  expect.poll(async () => colorAt(page, await onScreen[map](page, place)), { timeout: 60000 }).toBe(color);

test('the raster of a QGIS project is drawn from its file on all three maps', async ({ page }, testInfo) => {
  test.setTimeout(180000);
  const uploads = await openProject(page);
  await expectColor(page, 'maplibre', CLASS_1, 'red');
  await expectColor(page, 'maplibre', CLASS_2, 'green');
  await page.screenshot({ path: testInfo.outputPath('maplibre.png') });

  await openMapCardTab(page, /^Legend/);
  await expect(page.getByTestId('legend-layer').getByTestId('legend-entry')).toHaveText(['1', '2']);

  await page.getByRole('button', { name: 'Basemap & renderer' }).click();
  await page.locator('input[value="MapLibre"]').first().click();
  await page.getByRole('option', { name: 'CesiumJS', exact: true }).click();
  await page.waitForFunction(() => !!window.__viewtopiaViewer, null, { timeout: 60000 });
  await expectColor(page, 'cesium', CLASS_1, 'red');
  await expectColor(page, 'cesium', CLASS_2, 'green');
  await page.screenshot({ path: testInfo.outputPath('cesium.png') });

  await page.getByRole('tab', { name: '2D Map' }).click();
  await page.waitForFunction(() => window.__viewtopiaLeaflet);
  await expectColor(page, 'leaflet', CLASS_1, 'red');
  await expectColor(page, 'leaflet', CLASS_2, 'green');
  await page.screenshot({ path: testInfo.outputPath('leaflet.png') });
  expect(uploads).toEqual([]);
});

test('a local raster can be faded, removed and brought back, and is not saved', async ({ page }) => {
  await openProject(page);
  await openMapCardTab(page, /^Layers/);
  const row = page.locator(MAP_CARD).getByTestId('listed-layer-row');
  await expect(row).toContainText('Local file');
  await row.click();
  await row.getByRole('slider').press('Home');
  await expect.poll(async () => colorAt(page, await onScreen.maplibre(page, CLASS_1))).not.toBe('red');
  await row.getByRole('slider').press('End');
  await expectColor(page, 'maplibre', CLASS_1, 'red');

  await row.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(row).toHaveCount(0);
  await expect.poll(async () => colorAt(page, await onScreen.maplibre(page, CLASS_1))).not.toBe('red');
  await page.keyboard.press('Control+z');
  await expectColor(page, 'maplibre', CLASS_1, 'red');

  const saved = await page.evaluate(async () => {
    const { serializeProject } = await import('/src/features/project/projectFile.ts');
    return serializeProject('cover').ogcLayers;
  });
  expect(saved).toEqual([]);

  await row.click();
  await row.getByRole('button', { name: 'Upload', exact: true }).click();
  await expect(page.getByTestId('raster-upload-offer').getByRole('button', { name: 'Sign in' })).toBeVisible();
});

test('a picked GeoTIFF is drawn, and a click shows its cells', async ({ page }, testInfo) => {
  await openMap(page);
  await openTool(page, 'Data', 'Data Sources');
  const panel = page.locator(PANEL).filter({ hasText: 'Data Sources' });
  await panel.getByRole('tab', { name: 'Files' }).click();
  await panel.locator('input[type="file"]:not([webkitdirectory])').setInputFiles({
    name: 'heights-utm32.tif',
    mimeType: 'image/tiff',
    buffer: fixture('heights-utm32.tif'),
  });
  await expect(panel.getByTestId('import-status')).toHaveText('heights-utm32.tif: 96 x 64 cells, 1 band');
  await panel.getByRole('button', { name: /close/i }).first().click();

  await openTool(page, 'Map', 'Inspect');
  // the middle of column 48 and row 32
  const place = [7.442621, 46.934162];
  await page.evaluate((center) => window.__viewtopiaMap.jumpTo({ center, zoom: 16 }), place);
  await page.waitForFunction(() => window.__viewtopiaMap.areTilesLoaded());
  const { x, y } = await onScreen.maplibre(page, place);
  await page.mouse.click(x, y);
  await expect(page.getByTestId('raster-value-row')).toHaveCount(1);
  await expect(page.getByTestId('raster-value-row')).toContainText('32048');
  await page.screenshot({ path: testInfo.outputPath('values.png') });
});
