import { test, expect } from './console-guard';
import { MAP_CARD, openApp, openMapCardTab, openTool, PANEL } from './panel-helpers';

const box = (west, south, size) => [
  [west, south], [west + size, south], [west + size, south + size], [west, south + size], [west, south],
];
const feature = (geometry, properties) => ({ type: 'Feature', geometry, properties });
const SITES = {
  type: 'FeatureCollection',
  features: [
    feature({ type: 'Point', coordinates: [7.42, 43.73] }, { name: 'Condamine', rent: 30, owner: 'Ada' }),
    feature({ type: 'Point', coordinates: [7.46, 43.73] }, { name: 'Larvotto', rent: 90, owner: 'Bo' }),
    feature({ type: 'Polygon', coordinates: [box(7.43, 43.735, 0.02)] }, { name: 'Moneghetti', rent: 35, owner: 'Cy' }),
  ],
};
const SHOWN = ['Condamine', 'Moneghetti'];

// the shared basemap fixture answers font requests with empty files, which draws no text
const serveMapFont = (page) =>
  page.route('https://tiles.openfreemap.org/fonts/**', (route) =>
    route.fulfill({
      contentType: 'application/x-protobuf',
      path: `public/basemaps-assets/fonts/Noto Sans Regular/${route.request().url().split('/').pop()}`,
    }),
  );

const cesiumLabels = (page) =>
  page.evaluate(() => {
    const viewer = window.__viewtopiaViewer;
    if (!viewer || viewer.isDestroyed()) return [];
    const sources = Array.from({ length: viewer.dataSources.length }, (_, i) => viewer.dataSources.get(i));
    return sources
      .filter((source) => source.name?.startsWith('agent-layer-'))
      .flatMap((source) => source.entities.values)
      .filter((entity) => entity.label && entity.show)
      .map((entity) => entity.label.text.getValue())
      .sort();
  });

const maplibreLabels = (page) =>
  page.evaluate(() => {
    const map = window.__viewtopiaMap;
    const ids = (map?.getStyle()?.layers ?? []).map(({ id }) => id).filter((id) => id.startsWith('agent-label-'));
    if (ids.length === 0) return [];
    return map.queryRenderedFeatures({ layers: ids }).map(({ properties }) => properties.text).sort();
  });

const leafletLabels = async (page) =>
  (await page.locator('#leaflet-container .leaflet-marker-pane').innerText()).split('\n').filter(Boolean).sort();

async function chooseRenderer(page, label) {
  await page.getByRole('button', { name: 'Basemap & renderer' }).click();
  await page.locator('input[value="CesiumJS"], input[value="MapLibre"]').first().click();
  await page.getByRole('option', { name: label, exact: true }).click();
}

test('a filter, a label and click columns reach every renderer', async ({ page }, testInfo) => {
  await serveMapFont(page);
  await openApp(page);
  // cesium draws about one frame a second in software, and every click waits for several frames
  await page.getByRole('tab', { name: '2D Map' }).click();
  await openTool(page, 'Data', 'Data Sources');
  const panel = page.locator(PANEL).filter({ hasText: 'Data Sources' });
  await panel.getByRole('tab', { name: 'Files' }).click();
  await panel.locator('input[type="file"]:not([webkitdirectory])').setInputFiles({
    name: 'sites.geojson',
    mimeType: 'application/geo+json',
    buffer: Buffer.from(JSON.stringify(SITES)),
  });
  await expect(panel.getByTestId('import-status')).toHaveText('sites.geojson: 3 features');
  await page.keyboard.press('Escape');

  await openMapCardTab(page, /^Layers/);
  await page.getByTestId('agent-layer-chevron').click();
  const editor = page.getByTestId('feature-display-editor');
  await editor.getByRole('button', { name: 'Add condition' }).click();
  await editor.getByRole('combobox', { name: 'Filter column' }).click();
  await page.getByRole('option', { name: 'rent', exact: true }).click();
  await editor.getByRole('combobox', { name: 'Filter comparison' }).click();
  await page.getByRole('option', { name: '<=', exact: true }).click();
  await editor.getByLabel('Filter value').fill('40');
  await expect(editor.getByTestId('layer-filter-count')).toHaveText('2 of 3 features');
  await editor.getByRole('combobox', { name: 'Label', exact: true }).click();
  await page.getByRole('option', { name: 'name', exact: true }).click();
  await editor.getByRole('combobox', { name: 'Columns shown on click' }).click();
  await page.getByRole('option', { name: 'rent', exact: true }).click();
  await page.keyboard.press('Escape');
  await page.screenshot({ path: testInfo.outputPath('editor.png') });
  await page.locator(MAP_CARD).getByRole('tab', { name: 'Legend' }).click();

  const poll = { timeout: 60000 };
  await expect.poll(() => leafletLabels(page), poll).toEqual(SHOWN);
  await page.screenshot({ path: testInfo.outputPath('leaflet.png') });

  await openTool(page, 'Map', 'Inspect');
  await page.getByRole('tab', { name: '3D Globe' }).click();
  await expect.poll(() => cesiumLabels(page), poll).toEqual(SHOWN);
  await page.screenshot({ path: testInfo.outputPath('cesium.png') });

  await chooseRenderer(page, 'MapLibre');
  await expect.poll(() => maplibreLabels(page), poll).toEqual(SHOWN);
  await page.screenshot({ path: testInfo.outputPath('maplibre.png') });
  const point = await page.evaluate(() => {
    const map = window.__viewtopiaMap;
    const { x, y } = map.project([7.434, 43.739]);
    const canvas = map.getCanvas().getBoundingClientRect();
    return { x: x + canvas.x, y: y + canvas.y };
  });
  await page.mouse.click(point.x, point.y);
  const details = page.locator(PANEL).filter({ hasText: 'Feature Info' });
  await expect(details.locator('dt')).toHaveText(['rent']);
  await expect(details.locator('dd')).toHaveText(['35']);
});
