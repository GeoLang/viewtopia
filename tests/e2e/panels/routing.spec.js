import { test, expect } from '../console-guard';
import { MENU_ITEM, openApp, openBasemapRendererControl } from '../panel-helpers';

// two stops of the monaco bus feed at opposite ends of the network, more than a 15 minute walk apart
const PLACES = {
  'Place d’Armes': { lat: 43.732235, lon: 7.420249 },
  'Saint-Roman': { lat: 43.749375, lon: 7.436564 },
};

const tripLines = (page) =>
  page.evaluate(
    () => window.__viewtopiaMap?.getSource('agent-layer-routing-route')?.serialize().data.features ?? [],
  );

test('a transit trip is planned on the monaco feed and drawn in the colour of its route', async ({ page }) => {
  await page.route('**/api/geocode/forward*', (route) => {
    const { lat, lon } = PLACES[new URL(route.request().url()).searchParams.get('q')];
    const result = { display_name: 'stop', address: {}, lat, lon, kind: 'poi' };
    return route.fulfill({ json: { results: [result] } });
  });
  await openApp(page);
  await openBasemapRendererControl(page);
  await page.getByRole('textbox', { name: 'Renderer' }).click();
  await page.getByRole('option', { name: 'MapLibre' }).click();
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });

  await page.getByRole('button', { name: /^Actions/ }).click();
  await page.locator(MENU_ITEM).getByText('Route', { exact: true }).click();
  const panel = page.locator('[class*="mantine-Paper-root"]').filter({ hasText: 'Find Route' }).first();
  await panel.getByText('Transit', { exact: true }).click();

  const { feeds } = await page.evaluate(async () => (await fetch('/api/transit/feeds')).json());
  const departure = panel.getByLabel('Leave at (Europe/Paris)');
  await expect(departure).toHaveValue(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  await departure.fill(`${feeds[0].service_start}T08:30`);
  const [from, to] = Object.keys(PLACES);
  await panel.getByPlaceholder('Origin (address or place)').fill(from);
  await panel.getByPlaceholder('Destination').fill(to);
  const planned = page.waitForResponse('**/api/transit/plan*');
  await panel.getByRole('button', { name: 'Find Route' }).click();

  const [fastest] = (await (await planned).json()).journeys;
  const ride = fastest.legs.find((leg) => leg.kind === 'ride');
  await expect(panel.getByRole('list', { name: 'Trip legs' })).toContainText(ride.route.long_name);
  await expect(panel).toContainText('Compagnie des Autobus de Monaco');
  await expect.poll(async () => (await tripLines(page)).length, { timeout: 60000 }).toBe(fastest.legs.length);
  const drawn = (await tripLines(page)).find((line) => line.properties.leg === ride.route.short_name);
  expect(drawn.properties.stroke).toBe(`#${ride.route.color}`);
  expect(drawn.geometry.coordinates).toEqual(ride.geometry.map(([lat, lon]) => [lon, lat]));
  await page.screenshot({ path: 'test-results/routing-transit.png' });

  await panel.getByRole('button', { name: 'Close panel' }).click();
  await expect.poll(async () => (await tripLines(page)).length).toBe(0);
});
