import { readFileSync } from 'node:fs';
import { test, expect } from './console-guard';
import { openTool } from './panel-helpers';
import { serveEmptyServices } from './terrain-heights';

const fixture = (path) => readFileSync(new URL(`../unit/fixtures/${path}.xml`, import.meta.url), 'utf8');
const TILE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8Dwn4EIwDiqEAAxcQP9hiXvUAAAAABJRU5ErkJggg==', 'base64');

test('a dataset of a catalogue server opens the layers of its service, and one is drawn with its credit', async ({ page }) => {
  const constraints = [];
  const tiles = [];
  await serveEmptyServices(page);
  await page.route('https://www.geocat.ch/**', (route) => {
    constraints.push(new URL(route.request().url()).searchParams.get('constraint'));
    return route.fulfill({ contentType: 'text/xml', body: fixture('csw/iso-switzerland') });
  });
  await page.route('https://geodienste.ch/**', (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('request') === 'GetCapabilities') return route.fulfill({ contentType: 'text/xml', body: fixture('capabilities/wms') });
    tiles.push(url.searchParams.get('layers'));
    return route.fulfill({ contentType: 'image/png', body: TILE });
  });
  await page.goto('/');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
  await openTool(page, 'Data', 'Data Sources');
  const panel = page.getByTestId('data-sources-panel');
  await panel.getByRole('tab', { name: 'Open data' }).click();
  await expect(panel.getByLabel('Only in the map view')).toHaveCount(0);
  await panel.getByRole('combobox', { name: 'Portal' }).click();
  await page.getByRole('option', { name: 'Switzerland, geocat.ch' }).click();
  await panel.getByLabel('Search the open data of governments').fill('Waldreservate');
  await panel.getByRole('button', { name: 'Search' }).click();
  await expect(panel.getByTestId('open-dataset')).toContainText('Amt für Wald und Wild');
  expect(constraints[0]).not.toContain('BBOX');
  await panel.getByLabel('Only in the map view').check();
  await expect.poll(() => constraints.at(-1)).toContain('BBOX');

  await panel.getByRole('button', { name: 'Add Waldreservate (ZG)' }).click();
  await expect(panel.getByRole('tab', { name: 'Services' })).toHaveAttribute('aria-selected', 'true');
  await expect(panel.getByText('Choose the layer of the dataset')).toBeVisible();
  await panel.getByTestId('service-layer').filter({ hasText: 'TOPO-WMS' }).getByRole('button').click();

  await expect.poll(() => tiles, { timeout: 30000 }).toContain('TOPO-WMS');
  const credit = page.getByTestId('dataset-attributions');
  await expect(credit).toContainText('Amt für Wald und Wild');
  await expect(credit).toContainText('https://www.geocat.ch/geonetwork/srv/eng/catalog.search#/metadata/');

  await panel.getByRole('tab', { name: 'Open data' }).click();
  await expect(panel.getByTestId('open-dataset')).toHaveCount(1);
});
