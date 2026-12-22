import { test, expect } from '../console-guard';
import { MENU_ITEM, openApp, openBasemapRendererControl } from '../panel-helpers';

// the place d'armes stops of the monaco bus feed
const CENTRE = { lat: 43.7311, lng: 7.4197 };

const bands = (page) =>
  page.evaluate(
    () =>
      window.__viewtopiaMap?.getSource('agent-layer-travel-time-service-area')?.serialize().data.features ?? [],
  );

test('how far the monaco buses reach is drawn as one area per band', async ({ page }) => {
  await openApp(page);
  await openBasemapRendererControl(page);
  await page.getByRole('textbox', { name: 'Renderer' }).click();
  await page.getByRole('option', { name: 'MapLibre' }).click();
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });

  await page.getByRole('button', { name: 'Analysis' }).click();
  await page.locator(MENU_ITEM).getByText('Travel Time', { exact: true }).click();
  const panel = page.getByTestId('travel-time-panel');
  await panel.getByRole('textbox', { name: 'Profile' }).click();
  await page.getByRole('option', { name: 'transit' }).click();
  const { feeds } = await page.evaluate(async () => (await fetch('/api/transit/feeds')).json());
  await panel.getByLabel('Leave at (Europe/Paris)').fill(`${feeds[0].service_start}T08:30`);
  await panel.getByRole('button', { name: 'Set centre' }).click();
  await page.evaluate(
    (detail) => window.dispatchEvent(new CustomEvent('viewtopia:map:click', { detail })),
    CENTRE,
  );
  await panel.getByTestId('travel-time-bands').fill('5, 15');
  const answers = Promise.all(
    [300, 900].map((seconds) => page.waitForResponse(`**/api/transit/isochrone*max_seconds=${seconds}`)),
  );
  await panel.getByRole('button', { name: 'Draw service area' }).click();

  const [fiveMinutes, fifteenMinutes] = await Promise.all((await answers).map((answer) => answer.json()));
  expect(fifteenMinutes.reachable_stops).toBeGreaterThan(fiveMinutes.reachable_stops);
  await expect.poll(async () => (await bands(page)).length, { timeout: 60000 }).toBe(2);
  const drawn = await bands(page);
  expect(drawn.map((band) => band.properties.minutes)).toEqual([15, 5]);
  for (const [band, answer] of [[drawn[0], fifteenMinutes], [drawn[1], fiveMinutes]]) {
    expect(band.geometry.coordinates).toEqual(
      answer.areas.map((rings) => rings.map((ring) => ring.map(([lat, lon]) => [lon, lat]))),
    );
  }
  await page.screenshot({ path: 'test-results/travel-time-transit.png' });

  await panel.getByRole('button', { name: 'Close panel' }).click();
  await expect.poll(async () => (await bands(page)).length).toBe(0);
});
