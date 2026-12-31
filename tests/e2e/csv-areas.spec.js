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

async function dropCsv(page, name, text) {
  const drop = await page.evaluateHandle((file) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([file.text], file.name));
    return transfer;
  }, { name, text });
  for (const type of ['dragenter', 'drop']) await page.dispatchEvent('body', type, { dataTransfer: drop });
}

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

  await dropCsv(page, 'votes.csv', VOTES);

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

test('a dropped csv with semicolons asks whether 2,343 is a thousand or a decimal', async ({ page }) => {
  await serveEmptyServices(page);
  await page.route('https://cdn.jsdelivr.net/gh/nvkelso/**', (route) => route.fulfill({ json: COUNTRIES }));
  await page.goto('/');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
  await dropCsv(page, 'wages.csv', 'Mindestlohn;;\nStand 2026;;\nLand;Lohn;Monat\nDE;2,343;1\nFR;1,802;1\nEL;1,027;1\n');

  const dialog = page.getByRole('dialog', { name: 'Areas of wages' });
  await expect(dialog.getByTestId('area-table-matches')).toContainText('3 of 3 rows matched an area', { timeout: 30000 });
  await expect(dialog.getByTestId('area-table-format')).toHaveText(
    'Columns are separated by semicolons. Numbers have decimal commas. 2 rows above the header left out.',
  );
  const numbers = dialog.getByRole('combobox', { name: 'Numbers like 2,343' });
  await expect(numbers).toHaveValue('Decimals: 2.343');
  await numbers.click();
  await page.getByRole('option', { name: 'Thousands: 2343' }).click();
  await expect(numbers).toHaveValue('Thousands: 2343');
  await dialog.getByRole('button', { name: 'Add to map' }).click();

  await page.getByRole('tab', { name: 'Legend' }).click();
  await expect(page.getByTestId('legend-layer')).toContainText('1800 to 2340');
});
