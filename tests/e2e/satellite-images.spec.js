import { readFileSync } from 'node:fs';
import { test, expect, allowConsoleError } from './console-guard';
import { openTool } from './panel-helpers';

const BOOT_TIMEOUT = 60_000;
const TILE_KEY = 'a'.repeat(32);
const REASON = 'about 1500 MiB of images would have to be downloaded, and one run takes 1024 MiB. A cell size of 20 m fits.';
const TILE = readFileSync(new URL('fixtures/assets_orthophoto.png', import.meta.url));
const CHOICES = readFileSync(new URL('../unit/fixtures/image-periods.json', import.meta.url), 'utf8');

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

const imagesOf = (period, days) => ({
  period,
  found: 4,
  too_cloudy: 1,
  used: days.length,
  days,
  fewest_per_cell: 1,
  most_per_cell: days.length,
  square_metres_without_image: 0,
});

function trendSummary([first, last], firstYear) {
  const lastYear = Number(first.slice(0, 4));
  const years = Array.from({ length: lastYear - firstYear + 1 }, (_, index) => lastYear - index);
  const value = { lowest: -0.02, highest: 0.03, mean: 0.01 };
  return {
    kind: 'values',
    bands: [value, value, { lowest: 0.001, highest: 1, mean: 0.4 }],
    band_names: ['Change per year, significant only', 'Change per year', 'Chance without a trend'],
    first_band_drawn_as: 'fall_and_rise',
    images: years.map((year) => {
      const day = `${year}${first.slice(4)}`;
      return imagesOf([day, `${year}${last.slice(4)}`], [day]);
    }),
    change: null,
    trend: {
      first_year: firstYear,
      last_year: lastYear,
      fell_square_metres: 100_000,
      rose_square_metres: 2_300_000,
      not_significant_square_metres: 9_000_000,
      too_few_years_square_metres: 0,
    },
    credit: 'Contains modified Copernicus Sentinel data',
  };
}

async function routeServices(page) {
  const seen = { runs: [], tiles: [], polls: 0 };
  await page.route(
    (url) => /^\/(agora|agent|tiles|api)\//.test(url.pathname),
    (route, request) => {
      const { pathname, searchParams } = new URL(request.url());
      const path = pathname.replace('/tiles/v1', '');
      if (pathname.endsWith('/health')) return json(route, { status: 'stubbed' });
      if (pathname === '/agent/models') return json(route, { active: null, profiles: [] });
      if (pathname === '/agent/sessions/new') return json(route, { id: 's-1', name: 'Session 1' });
      if (path === '/users/me') return json(route, { id: 'ada', role: 'editor' });
      if (path === '/image-periods' && request.method() === 'POST') {
        const body = request.postDataJSON();
        seen.runs.push(body);
        if (!body.cell_size) return json(route, { error: REASON, finest_cell_size: 20 }, 400);
        const started = { id: 'result', name: 'Burned land', asset_type: 'imagery', tile_key: TILE_KEY };
        return json(route, { ...started, job_id: 'job', download_bytes: 5e8 }, 202);
      }
      if (path === '/image-periods') return route.fulfill({ contentType: 'application/json', body: CHOICES });
      if (path === '/jobs/job') {
        seen.polls += 1;
        const [status, progress] = seen.polls > 2 ? ['done', 1] : ['running', 0.25];
        return json(route, { status, progress, error: null });
      }
      if (path.endsWith('/imagery/tilejson.json')) {
        const [{ period, compare_with: earlier, first_year: firstYear }] = seen.runs.slice(-1);
        if (firstYear) return json(route, { bounds: [26, 40.9, 26.1, 41], summary: trendSummary(period, firstYear) });
        const summary = {
          kind: 'values',
          bands: [{ lowest: -0.7, highest: 0.2, mean: -0.1 }],
          images: [imagesOf(period, [period[0], period[1]]), imagesOf(earlier, [earlier[0]])],
          change: { least_change: 0.27, fell_square_metres: 1_200_000, rose_square_metres: 0 },
          credit: 'Contains modified Copernicus Sentinel data',
        };
        return json(route, { bounds: [26, 40.9, 26.1, 41], summary });
      }
      if (path === '/assets/result/raster.tif') return route.fulfill({ contentType: 'image/tiff', body: 'II*' });
      if (path.startsWith('/assets/result/imagery/')) {
        seen.tiles.push(searchParams.get('tile_key'));
        return route.fulfill({ contentType: 'image/png', body: TILE });
      }
      return json(route, []);
    },
  );
  return seen;
}

async function openPanel(page) {
  await page.addInitScript(() => {
    localStorage.setItem('viewtopia-first-run', 'dismissed');
    localStorage.setItem('viewtopia-tour-done', '1');
    const token = `header.${btoa(JSON.stringify({ sub: 'ada' }))}.signature`;
    localStorage.setItem('viewtopia_auth', JSON.stringify({ user: { name: 'ada' }, token }));
  });
  await page.goto('/');
  await page.waitForFunction(() => !!window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: BOOT_TIMEOUT });
  await page.evaluate(() => window.__viewtopiaMap.jumpTo({ center: [26.05, 40.95], zoom: 11 }));
  await openTool(page, 'Analysis', 'Satellite images');
  return page.getByTestId('satellite-images-panel');
}

test('the burned land between two months is computed for the view, drawn and downloaded', async ({ page }) => {
  allowConsoleError(page, /Failed to load resource.*400.*\/image-periods/);
  const seen = await routeServices(page);
  const panel = await openPanel(page);
  await panel.getByRole('combobox', { name: 'Show' }).click();
  await page.getByRole('option', { name: 'Burned land (NBR)' }).click();
  await panel.getByLabel('Images from').fill('2023-09-01');
  await panel.getByLabel('Images to').fill('2023-09-30');
  await panel.getByRole('combobox', { name: 'Result' }).click();
  await page.getByRole('option', { name: 'Change since an earlier period' }).click();
  await panel.getByLabel('Earlier from').fill('2023-06-01');
  await panel.getByLabel('Earlier to').fill('2023-06-30');
  const run = panel.getByRole('button', { name: 'Run for the current view' });
  await run.click();
  await expect(panel.getByRole('alert')).toHaveText(REASON);
  await panel.getByRole('button', { name: 'Use cells of 20 m' }).click();
  await run.click();
  await expect(panel.getByText('Downloading images, 25 %')).toBeVisible();

  await expect(panel.getByTestId('image-summary')).toContainText('Fell by 0.27 or more: 120.00 ha');
  await expect(panel.getByTestId('image-summary')).toContainText('2023-06-01 to 2023-06-30: 1 image used');
  expect(seen.runs[1]).toMatchObject({
    collection: 'sentinel-2',
    measure: 'nbr',
    period: ['2023-09-01', '2023-09-30'],
    compare_with: ['2023-06-01', '2023-06-30'],
    cell_size: 20,
  });
  const [west, south, east, north] = seen.runs[1].region;
  expect(west < 26.05 && 26.05 < east && south < 40.95 && 40.95 < north).toBe(true);

  await expect.poll(() => new Set(seen.tiles)).toEqual(new Set([TILE_KEY]));
  const download = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Download GeoTIFF' }).click();
  expect((await download).suggestedFilename()).toBe('Burned land.tif');
});

test('the trend of ten years is computed for the view with its significance', async ({ page }) => {
  allowConsoleError(page, /Failed to load resource.*400.*\/image-periods/);
  const seen = await routeServices(page);
  const panel = await openPanel(page);
  await panel.getByRole('combobox', { name: 'Result' }).click();
  await page.getByRole('option', { name: 'Trend over years' }).click();
  await panel.getByLabel('Images from').fill('2025-06-01');
  await panel.getByLabel('Images to').fill('2025-08-31');
  await panel.getByLabel('Same days of each year since').fill('2022');
  await expect(panel.getByTestId('satellite-images-missing')).toHaveText('The first year has to be 2021 or earlier.');
  await panel.getByLabel('Same days of each year since').fill('2017');
  await panel.getByLabel('Cell size, m').fill('20');
  await panel.getByRole('button', { name: 'Run for the current view' }).click();

  const summary = panel.getByTestId('image-summary');
  await expect(summary).toContainText('Significant rise: 230.00 ha');
  await expect(summary).toContainText('No significant trend: 900.00 ha');
  await expect(summary).toContainText('of each year: 2025: 1, 2024: 1');
  await expect(panel.getByTestId('raster-tools-summary')).toContainText('Chance without a trend');
  expect(seen.runs[0]).toMatchObject({ result: 'trend', first_year: 2017, statistic: 'median' });
  await expect.poll(() => new Set(seen.tiles)).toEqual(new Set([TILE_KEY]));
});
