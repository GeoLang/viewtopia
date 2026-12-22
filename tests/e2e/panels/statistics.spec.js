import { test, expect } from '../console-guard';
import { MENU_ITEM, PANEL, openApp, openBasemapRendererControl } from '../panel-helpers';
import { georgiaCounties } from '../../georgia';

const LAYER = 'georgia.geojson';
const GRAY = '#9ca3af';
const EDUCATION_VARIABLES = ['PctRural', 'PctPov', 'PctBlack'];

async function choose(page, panel, label, option) {
  await panel.getByRole('textbox', { name: label }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

async function openStatistics(page, features) {
  await openApp(page);
  await openBasemapRendererControl(page);
  await page.getByRole('textbox', { name: 'Renderer' }).click();
  await page.getByRole('option', { name: 'MapLibre' }).click();
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });

  await page.getByRole('button', { name: 'Data' }).click();
  await page.locator(MENU_ITEM).getByText('Data Sources', { exact: true }).click();
  const sources = page.locator(PANEL).filter({ hasText: 'Data Sources' });
  await sources.getByRole('tab', { name: 'Files' }).click();
  await sources.locator('input[type="file"]').setInputFiles({
    name: LAYER,
    mimeType: 'application/geo+json',
    buffer: Buffer.from(JSON.stringify({ type: 'FeatureCollection', features })),
  });
  await expect(sources.getByTestId('import-status')).toHaveText(`${LAYER}: ${features.length} features`);
  await page.keyboard.press('Escape');
  await expect(sources).toHaveCount(0);

  await page.getByRole('button', { name: 'Data' }).click();
  await page.locator(MENU_ITEM).getByText('Geoprocessing', { exact: true }).click();
  const panel = page.locator(PANEL).filter({ hasText: 'Geoprocessing' });
  await choose(page, panel, 'Input layer', LAYER);
  return panel;
}

async function pickRegression(page, panel, tool, dependent, explanatory) {
  await choose(page, panel, 'Tool', tool);
  await choose(page, panel, 'Dependent variable', dependent);
  await panel.getByRole('textbox', { name: 'Explanatory variables' }).click();
  for (const name of explanatory) {
    await page.getByRole('option', { name, exact: true }).click();
  }
  await panel.getByRole('textbox', { name: 'Explanatory variables' }).click();
}

async function run(panel, title, featureCount = 159) {
  await panel.getByRole('button', { name: 'Run tool' }).click();
  await expect(panel.getByText(`${title}: ${featureCount} features`)).toBeVisible({ timeout: 90000 });
  return panel.getByTestId('statistics-report');
}

async function drawnColors(page, column, areaKeys) {
  // maplibre leaves null properties out of the features it renders, so the column has a value on every county
  const read = () =>
    page.evaluate(
      ({ column, areaKeys }) =>
        areaKeys.map((key) => {
          const drawn = window.__viewtopiaMap
            .queryRenderedFeatures()
            .find((f) => f.properties.AreaKey === key && column in f.properties);
          const color = drawn?.layer.paint['circle-color'];
          if (!color) return null;
          return [color.r, color.g, color.b].map((channel) => Math.round(channel * 255)).join(',');
        }),
      { column, areaKeys },
    );
  await expect.poll(async () => (await read()).includes(null), { timeout: 30000 }).toBe(false);
  return read();
}

const channels = (hex) =>
  [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16)).join(',');

test('regression reports the published Georgia coefficients and maps the residuals', async ({ page }) => {
  const counties = georgiaCounties();
  const panel = await openStatistics(page, counties);
  await pickRegression(page, panel, 'Linear regression (OLS)', 'PctBach', EDUCATION_VARIABLES);

  const report = await run(panel, 'Linear regression (OLS)');
  await expect(report.getByRole('row', { name: /PctPov/ }).getByRole('cell')).toHaveText([
    'PctPov', '-0.3458', '0.07086', '<0.001', '0.002', '2.45',
  ]);
  await expect(report).toContainText('AICc 908.32');
  await expect(report).toContainText("Residuals are clustered (Moran's I 0.092, p 0.003)");

  await panel.getByRole('button', { name: 'Add as layer' }).click();
  // the county with the largest residual, and standardized residuals of 2.55 and -0.38
  const keys = [counties[28].properties.AreaKey, 13089, 13001];
  expect(await drawnColors(page, 'ols_standardized_residual', keys)).toEqual([
    '202,0,32',
    '244,165,130',
    '247,247,247',
  ]);
});

test('local regression reports the mgwr fit and maps where poverty is significant', async ({ page }) => {
  const panel = await openStatistics(page, georgiaCounties());
  await pickRegression(page, panel, 'Local regression (GWR)', 'PctBach', EDUCATION_VARIABLES);
  await choose(page, panel, 'Bandwidth value', 'Enter a value');
  await panel.getByLabel('Features in reach').fill('90');

  const report = await run(panel, 'Local regression (GWR)');
  await expect(report).toContainText('Bandwidth 90 features, R² 0.592, AICc 896.70');
  await expect(report.getByRole('row', { name: /PctPov/ }).getByRole('cell')).toHaveText([
    'PctPov', '-0.5413', '-0.251', '-0.05202', '57',
  ]);

  await expect(panel.getByRole('textbox', { name: 'Shade by' })).toHaveValue('gwr_significant_PctRural');
  await choose(page, panel, 'Shade by', 'gwr_significant_PctPov');
  await panel.getByRole('button', { name: 'Add as layer' }).click();
  // the counties with the lowest and the highest significant coefficient, and one with none
  expect(await drawnColors(page, 'gwr_local_r2', [13045, 13081, 13001])).toEqual([
    '68,1,84',
    '253,231,37',
    channels(GRAY),
  ]);
});

test('a gaussian bandwidth search over the most features allowed ends within 30 seconds', async ({ page }, testInfo) => {
  const FEATURE_LIMIT = 5000;
  const variables = Array.from({ length: 10 }, (_, index) => `x${index}`);
  let seed = 1;
  const random = () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
  const features = Array.from({ length: FEATURE_LIMIT }, () => {
    const longitude = -85 + 4 * random();
    const properties = Object.fromEntries(variables.map((name) => [name, random() - 0.5]));
    const slope = longitude + 83;
    properties.y = variables.reduce((sum, name) => sum + slope * properties[name], random());
    return {
      type: 'Feature',
      properties,
      geometry: { type: 'Point', coordinates: [longitude, 30 + 5 * random()] },
    };
  });
  const panel = await openStatistics(page, features);
  await pickRegression(page, panel, 'Local regression (GWR)', 'y', variables);
  await choose(page, panel, 'Kernel', 'Gaussian');

  const start = Date.now();
  await run(panel, 'Local regression (GWR)', FEATURE_LIMIT);
  const seconds = (Date.now() - start) / 1000;
  await testInfo.attach('gwr-search-seconds', { body: String(seconds), contentType: 'text/plain' });
  expect(seconds).toBeLessThan(30);
});

test('the autocorrelation tools report and draw the Georgia clusters esda finds', async ({ page }) => {
  const counties = georgiaCounties();
  const lowNearHigh = counties[6].properties.AreaKey;
  const panel = await openStatistics(page, counties);

  await choose(page, panel, 'Tool', "Spatial autocorrelation (Moran's I)");
  await choose(page, panel, 'Value', 'PctBach');
  await expect(await run(panel, "Spatial autocorrelation (Moran's I)")).toContainText(
    "Nearby features have similar PctBach (Moran's I 0.199, z 5.62, p <0.001).",
  );

  await choose(page, panel, 'Tool', 'Clusters and outliers (LISA)');
  await expect(await run(panel, 'Clusters and outliers (LISA)')).toContainText(
    '8 high-high, 0 low-low, 0 high-low, 2 low-high.',
  );
  await panel.getByRole('button', { name: 'Add as layer' }).click();
  expect(await drawnColors(page, 'local_moran_i', [13089, lowNearHigh, 13001])).toEqual(
    ['#ca0020', '#92c5de', GRAY].map(channels),
  );

  await choose(page, panel, 'Tool', 'Hot spots (Getis-Ord Gi*)');
  await expect(await run(panel, 'Hot spots (Getis-Ord Gi*)')).toContainText(
    '10 in hot spots, 0 in cold spots.',
  );
  await panel.getByRole('button', { name: 'Add as layer' }).click();
  expect(await drawnColors(page, 'gi_star_z', [13089, lowNearHigh, 13001])).toEqual([
    '202,0,32',
    '244,165,130',
    channels(GRAY),
  ]);

  await panel.getByRole('textbox', { name: 'Neighbours' }).click();
  await page.getByRole('option', { name: 'Within a distance' }).click();
  await panel.getByLabel('Distance (m)').fill('1');
  await panel.getByRole('button', { name: 'Run tool' }).click();
  await expect(panel.getByText('159 features have no neighbour within the distance')).toBeVisible();
});
