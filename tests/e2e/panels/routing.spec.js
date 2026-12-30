import { test, expect } from '../console-guard';
import { openApp, openBasemapRendererControl, openTool } from '../panel-helpers';

// two stops of the monaco bus feed at opposite ends of the network, more than a 15 minute walk apart
const PLACES = {
  'Place d’Armes': { lat: 43.732235, lon: 7.420249 },
  'Saint-Roman': { lat: 43.749375, lon: 7.436564 },
};

const tripLines = (page) =>
  page.evaluate(
    () => {
      const map = window.__viewtopiaMap;
      const id = Object.keys(map?.getStyle()?.sources ?? {}).find((source) => source.startsWith('agent-layer-routing-route'));
      return id ? map.getSource(id).serialize().data.features : [];
    },
  );

test('a transit trip is planned on the monaco feed and drawn in the colour of its route', async ({ page }) => {
  await page.route('**/api/geocode/forward*', (route) => {
    const { lat, lon } = PLACES[new URL(route.request().url()).searchParams.get('q')];
    const result = { display_name: 'stop', address: {}, lat, lon, kind: 'poi', match_type: 'exact' };
    return route.fulfill({ json: { results: [result] } });
  });
  await openApp(page);
  await openBasemapRendererControl(page);
  await page.getByRole('combobox', { name: 'Renderer' }).click();
  await page.getByRole('option', { name: 'MapLibre' }).click();
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });

  await openTool(page, 'Actions', 'Route');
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

  const nextHour = page.waitForResponse('**/api/transit/plan*window_minutes=60*');
  await panel.getByRole('button', { name: 'Later departures, from 08:30' }).click();
  const lastRide = (await (await nextHour).json()).journeys.filter((journey) => journey.rides > 0).at(-1);
  const clock = (time) => time.slice('YYYY-MM-DDT'.length, 'YYYY-MM-DDTHH:MM'.length);
  await expect(
    panel.getByRole('button', { name: `${clock(lastRide.departure)} to ${clock(lastRide.arrival)}` }),
  ).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Later departures, from 09:30' })).toBeVisible();

  await panel.getByText('Arrive by', { exact: true }).click();
  await panel.getByLabel('Arrive by (Europe/Paris)').fill(`${feeds[0].service_start}T18:00`);
  const plannedBack = page.waitForResponse('**/api/transit/plan*arrival=*');
  await panel.getByRole('button', { name: 'Find Route' }).click();
  const [latest] = (await (await plannedBack).json()).journeys;
  expect(latest.arrival.slice(0, 'YYYY-MM-DDTHH:MM'.length) <= `${feeds[0].service_start}T18:00`).toBe(true);
  await expect(
    panel.getByRole('button', { name: `${clock(latest.departure)} to ${clock(latest.arrival)}`, pressed: true }),
  ).toBeVisible();
  await expect
    .poll(async () => (await tripLines(page)).map((line) => line.geometry.coordinates), { timeout: 60000 })
    .toEqual(latest.legs.map((leg) => leg.geometry.map(([lat, lon]) => [lon, lat])));
  await page.screenshot({ path: 'test-results/routing-transit-arrival.png' });

  await panel.getByRole('button', { name: 'Close panel' }).click();
  await expect.poll(async () => (await tripLines(page)).length).toBe(0);
});
