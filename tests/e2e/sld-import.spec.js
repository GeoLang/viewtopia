import { test, expect } from './console-guard';
import { openMapCardTab, MAP_CARD } from './panel-helpers';
import { expectDrawnFills, importSld, LAND_USE, LAND_USE_COLOURS, sldFixture } from './sld-helpers';
import { serveEmptyServices } from './terrain-heights';

test('an SLD file colours a layer without a request to the server', async ({ page }) => {
  const gatewayRequests = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith('/ogc/')) gatewayRequests.push(request.url());
  });
  await serveEmptyServices(page);
  await page.goto('/');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
  await page.evaluate(
    (geojson) => window.__viewtopiaRunAction({ name: 'data.add_geojson', args: { geojson, layer_name: 'Land use' } }),
    LAND_USE,
  );
  await openMapCardTab(page, /^Layers/);
  await page.locator(MAP_CARD).getByText('Land use', { exact: true }).click();

  await importSld(page, sldFixture('categorized.sld'));
  await expect(page.getByTestId('sld-applied')).toHaveText('categorized symbology from landuse / by-type');
  await expect(page.getByTestId('agent-layer-legend-class')).toHaveCount(2);
  await expectDrawnFills(page, LAND_USE_COLOURS);

  await importSld(page, sldFixture('not-carried.sld'));
  await expect(page.getByTestId('sld-nothing-classified')).toBeVisible();
  await expect(page.getByTestId('sld-unsupported')).toContainText('And (big-towns): rule dropped');

  await importSld(page, sldFixture('truncated.sld'));
  await expect(page.getByTestId('sld-error')).toContainText('the SLD is not readable XML: the document ends inside an element');
  await expectDrawnFills(page, LAND_USE_COLOURS);
  expect(gatewayRequests).toEqual([]);
});
