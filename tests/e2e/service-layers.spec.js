import { readFileSync } from 'node:fs';
import { test, expect } from './console-guard';
import { openTool } from './panel-helpers';
import { serveEmptyServices } from './terrain-heights';

const capabilities = (name) => readFileSync(new URL(`../unit/fixtures/capabilities/${name}.xml`, import.meta.url), 'utf8');
const TILE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8Dwn4EIwDiqEAAxcQP9hiXvUAAAAABJRU5ErkJggg==', 'base64');

async function openServices(page) {
  await page.goto('/');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
  await openTool(page, 'Data', 'Data Sources');
  return page.getByTestId('data-sources-panel');
}

function widerThanPanel(panel) {
  return panel.locator('.mantine-ScrollArea-viewport').evaluateAll((viewports) =>
    viewports.flatMap((viewport) => {
      const right = viewport.getBoundingClientRect().left + viewport.clientWidth;
      return [...viewport.querySelectorAll('*')]
        .filter((element) => element.getBoundingClientRect().right > right + 1)
        .map((element) => `${element.className} ${element.textContent.slice(0, 40)}`);
    }),
  );
}

test('the address of a WMTS lists its layers, and one is drawn', async ({ page }) => {
  const tiles = [];
  await serveEmptyServices(page);
  await page.route('https://data.geopf.fr/wmts?*', (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('request') === 'GetCapabilities') return route.fulfill({ contentType: 'text/xml', body: capabilities('wmts-parameters') });
    tiles.push(url.searchParams);
    return route.fulfill({ contentType: 'image/png', body: TILE });
  });
  const panel = await openServices(page);
  await panel.getByPlaceholder('Service URL').fill('data.geopf.fr/wmts');
  await panel.getByRole('button', { name: 'Show layers' }).click();

  await expect(panel.getByTestId('service-layer')).toHaveCount(2);
  expect(await widerThanPanel(panel)).toEqual([]);
  await expect(panel.getByText('not in web Mercator (EPSG:3857), only in EPSG:2154')).toBeVisible();
  await panel.getByLabel('Filter the list').fill('plan');
  await expect(panel.getByTestId('service-layer')).toHaveCount(1);
  await panel.getByRole('button', { name: 'Add Plan IGN' }).click();

  await expect(panel.getByTestId('ogc-status')).toHaveText('Added Plan IGN');
  expect(await widerThanPanel(panel)).toEqual([]);
  await expect.poll(() => tiles.length, { timeout: 30000 }).toBeGreaterThan(0);
  expect(tiles[0].get('tilematrixset')).toBe('PM_0_19');
  expect(Number(tiles[0].get('tilematrix'))).toBeGreaterThanOrEqual(0);
  await expect(page.getByTestId('dataset-attributions')).toContainText('IGN');
});

test('an ArcGIS server is opened folder by folder, and a layer is added', async ({ page }) => {
  const root = 'https://gis.town.example/arcgis/rest/services';
  const services = Array.from({ length: 120 }, (_, index) => ({ name: `parks/Survey ${index}`, type: 'FeatureServer' }));
  const buoy = { type: 'Feature', geometry: { type: 'Point', coordinates: [7.42, 43.73] }, properties: { side: 'port' } };
  await serveEmptyServices(page);
  await page.route(`${root}**`, (route) => {
    const url = new URL(route.request().url());
    const path = decodeURIComponent(url.pathname).slice('/arcgis/rest/services'.length);
    const answers = {
      '': { folders: ['parks'], services: [] },
      '/parks': { folders: [], services },
      '/parks/Survey 117/FeatureServer': { layers: [{ id: 3, name: 'Buoys' }] },
      '/parks/Survey 117/FeatureServer/3': { copyrightText: 'Harbour office' },
      '/parks/Survey 117/FeatureServer/3/query': url.searchParams.has('returnCountOnly') ? { count: 1 } : { type: 'FeatureCollection', features: [buoy] },
    };
    return route.fulfill({ json: answers[path] });
  });
  const panel = await openServices(page);
  await panel.getByPlaceholder('Service URL').fill(root);
  await panel.getByRole('button', { name: 'Show layers' }).click();
  await panel.getByRole('button', { name: 'Open parks' }).click();

  await expect(panel.getByTestId('service-layer-count')).toHaveText('120 in the list');
  await expect(panel.getByTestId('service-layer')).toHaveCount(50);
  await panel.getByLabel('Filter the list').fill('survey 117');
  await panel.getByRole('button', { name: 'Open Survey 117' }).click();
  await panel.getByRole('button', { name: 'Add Buoys' }).click();

  await expect(panel.getByTestId('ogc-status')).toContainText('Buoys: 1 features');
  await expect(page.getByTestId('dataset-attributions')).toContainText('Harbour office');
  await expect(page.locator('[data-map-card]').getByText('Buoys')).toBeVisible();
  await panel.getByRole('button', { name: 'Back' }).click();
  await expect(panel.getByTestId('service-layer-count')).toHaveText('120 in the list');
});
