import { test, expect } from './console-guard';
import { serveEmptyServices } from './terrain-heights';
import { COUNTIES, COUNTRIES, FORMER_COUNTIES, STATES } from '../statisticsOffices';

const VOTES = [
  'county,year,votes,turnout,fips',
  ...['Autauga,1001', 'Baldwin,1003', 'Barbour,1005', 'Fairfield,9001', 'Shannon,46113', 'Nowhere,1999'].flatMap((county, at) => {
    const [name, fips] = county.split(',');
    return [2016, 2020].map((year) => `${name},${year},"${at + 1},${year - 1900}",${at * 7 + year - 2000}%,${fips}`);
  }),
].join('\n');

test('a dropped csv whose county numbers lost their zeros becomes a coloured map', async ({ page }) => {
  await serveEmptyServices(page);
  await page.route('https://cdn.jsdelivr.net/gh/nvkelso/**', (route) => route.fulfill({ json: COUNTRIES }));
  await page.route('https://tigerweb.geo.census.gov/**', (route) => {
    const address = route.request().url();
    if (address.includes('/MapServer/9/')) return route.fulfill({ json: STATES });
    return route.fulfill({ json: address.includes('ACS2018') ? FORMER_COUNTIES : COUNTIES });
  });
  await page.goto('/');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });

  const drop = await page.evaluateHandle((votes) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([votes], 'votes.csv'));
    return transfer;
  }, VOTES);
  for (const type of ['dragenter', 'drop']) await page.dispatchEvent('body', type, { dataTransfer: drop });

  const dialog = page.getByRole('dialog', { name: 'Areas of votes' });
  await expect(dialog.getByTestId('area-table-matches')).toContainText('5 of 6 rows matched an area', { timeout: 30000 });
  await expect(dialog.getByTestId('area-table-unmatched')).toHaveText('1999 Nowhere');
  await expect(dialog.getByRole('combobox', { name: 'Column with the areas' })).toHaveValue('fips');
  await expect(dialog.getByRole('combobox', { name: 'Kind of area' })).toHaveValue('US counties, FIPS numbers');
  await expect(dialog.getByRole('combobox', { name: 'Year or period', exact: true })).toHaveValue('2020 (6 areas)');

  await dialog.getByRole('combobox', { name: 'Values' }).click();
  await page.getByRole('option', { name: 'turnout' }).click();
  await dialog.getByRole('combobox', { name: 'Year or period', exact: true }).click();
  await page.getByRole('option', { name: '2016 (6 areas)' }).click();
  await dialog.getByRole('button', { name: 'Add to map' }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('dataset-attributions')).toContainText('U.S. Census Bureau');
  await page.getByRole('tab', { name: 'Legend' }).click();
  const legend = page.getByTestId('legend-layer');
  await expect(legend).toContainText('2016 turnout: votes');
  await expect(legend.getByTestId('legend-swatch')).toHaveCount(5);
});
