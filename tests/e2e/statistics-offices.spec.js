import { test, expect } from './console-guard';
import { openTool } from './panel-helpers';
import { serveEmptyServices } from './terrain-heights';
import { COUNTRIES, EUROSTAT_CODES, EUROSTAT_TABLES, eurostatData, REGIONS_2021, REGIONS_2024 } from '../statisticsOffices';

const EUROSTAT = 'https://ec.europa.eu/eurostat/api/dissemination';

test('a table of a statistics office colours regions by a value and a year', async ({ page }) => {
  await serveEmptyServices(page);
  await page.route('https://cdn.jsdelivr.net/gh/nvkelso/**', (route) => route.fulfill({ json: COUNTRIES }));
  await page.route('https://gisco-services.ec.europa.eu/**', (route) =>
    route.fulfill({ json: route.request().url().includes('2024') ? REGIONS_2024 : REGIONS_2021 }),
  );
  await page.route(`${EUROSTAT}/sdmx/2.1/dataflow/**`, (route) => route.fulfill({ json: EUROSTAT_TABLES }));
  await page.route(`${EUROSTAT}/sdmx/2.1/contentconstraint/**`, (route) => route.fulfill({ contentType: 'text/xml', body: EUROSTAT_CODES }));
  await page.route(`${EUROSTAT}/statistics/**`, (route) => route.fulfill({ json: eurostatData(new URL(route.request().url()).searchParams) }));

  await page.goto('/');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
  await openTool(page, 'Data', 'Data Sources');
  await page.getByRole('tab', { name: 'Open data' }).click();
  await page.getByLabel('Search the open data of governments').fill('unemployment');
  await page.getByRole('combobox', { name: 'Portal' }).click();
  await page.getByRole('option', { name: 'Eurostat' }).click();
  await page.getByRole('button', { name: 'Choose values of Unemployment rates by sex and NUTS 2 region', exact: true }).click();

  const choices = page.getByTestId('statistics-choices');
  await expect(choices.getByRole('combobox', { name: 'Year' })).toHaveValue('2023 (4 areas)', { timeout: 30000 });
  await expect(choices).toContainText('non-commercial');
  await choices.getByRole('combobox', { name: 'Sex' }).click();
  await page.getByRole('option', { name: 'Males' }).click();
  await expect(choices.getByRole('combobox', { name: 'Unit of measure' })).toHaveValue('Thousand persons');
  await choices.getByRole('combobox', { name: 'Year' }).click();
  await page.getByRole('option', { name: '2022 (4 areas)' }).click();
  await choices.getByRole('button', { name: 'Add to map' }).click();

  await expect(choices.getByTestId('statistics-status')).toContainText('3 of 4 areas matched', { timeout: 30000 });
  await expect(page.getByTestId('dataset-attributions')).toContainText('Eurostat (unemp_r)');
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Legend' }).click();
  const legend = page.getByTestId('legend-layer');
  await expect(legend).toContainText('2022 Unemployment rates by sex and NUTS 2 region: Males, Thousand persons');
  await expect(legend.getByTestId('legend-swatch')).toHaveCount(3);
});
