import { test, expect } from './console-guard';
import { serveEmptyServices } from './terrain-heights';

const TOOLS = [
  'Space-Time',
  'Coordinate Tools',
  'Export Map',
  'KML Tools',
  'OSM Downloader',
  'Raster Classification',
  'Shape Tools',
  'Advanced Sketching',
  'Street View',
  'Survey',
  'Terrain Profile',
];

const controlsOffScreen = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.panel-dock :is(button, a, input, textarea)')]
      .filter((control) => control.checkVisibility() && !control.closest('.mantine-TableScrollContainer-scrollContainer'))
      .filter((control) => {
        const { left, right, width } = control.getBoundingClientRect();
        const dock = control.closest('.panel-dock').getBoundingClientRect();
        return width > 0 && (left < dock.left - 1 || right > dock.right + 1);
      })
      .map((control) => control.getAttribute('aria-label') ?? control.textContent ?? control.tagName),
  );

test('plugin and floating panels fit a phone, leave the toolbar free and close', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await serveEmptyServices(page);
  await page.addInitScript(() => localStorage.setItem('viewtopia-first-run', 'dismissed'));
  await page.goto('/');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });

  for (const tool of TOOLS) {
    await page.getByRole('button', { name: 'All tools' }).click();
    await page.getByRole('menuitem', { name: tool, exact: true }).click();
    const close = page.locator('.panel-dock').getByRole('button', { name: 'Close panel' });
    await expect(close, tool).toBeVisible();
    expect(await controlsOffScreen(page), tool).toEqual([]);
    // a trial click fails when another element covers the button
    await page.getByRole('tab', { name: '3D Globe' }).click({ trial: true });
    await close.click();
    await expect(close, tool).toBeHidden();
  }
});
