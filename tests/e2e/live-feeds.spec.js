import { test, expect } from './console-guard';
import { openMapCardTab, openTool } from './panel-helpers';
import { serveEmptyServices } from './terrain-heights';
import { vehicleFeed } from '../vehicleFeed';

const FEED = 'https://buses.example/positions.pb';
const SERVICE = 'https://sensors.example/v1.1';

const drawnPositions = (page) =>
  page.evaluate(() =>
    window.__viewtopiaMap
      .queryRenderedFeatures()
      .filter(({ layer }) => layer.id.startsWith('agent-layer-'))
      .map(({ geometry }) => geometry.coordinates.map((degrees) => Math.round(degrees * 100) / 100)),
  );

async function openLiveTab(page) {
  await page.goto('/');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
  await openTool(page, 'Data', 'Data Sources');
  await page.getByRole('tab', { name: 'Live', exact: true }).click();
}

test('vehicles of a GTFS-Realtime feed move when it is read again, and a failed read is shown', async ({ page }) => {
  await serveEmptyServices(page);
  let reads = 0;
  await page.route(FEED, (route) => {
    reads += 1;
    // chromium logs every failed answer as a console error, so the failure is a page instead of a feed
    if (reads > 2) return route.fulfill({ body: 'maintenance' });
    const bus = { id: 'bus 7', route: '12', latitude: 45, longitude: 7 + reads / 100 };
    return route.fulfill({ body: Buffer.from(vehicleFeed(Math.floor(Date.now() / 1000), [bus])) });
  });
  await openLiveTab(page);
  await page.getByRole('textbox', { name: 'Address' }).fill(FEED);
  await page.getByLabel('Layer name').fill('Town buses');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByTestId('live-feed-added')).toHaveText('Added Town buses');

  await openMapCardTab(page, 'Layers');
  const status = page.getByTestId('live-feed-status');
  await expect(status).toContainText('1 vehicle,');
  await expect(status).toContainText('live');
  await expect.poll(() => drawnPositions(page), { timeout: 20000 }).toEqual([[7.01, 45]]);
  await expect.poll(() => drawnPositions(page), { timeout: 40000 }).toEqual([[7.02, 45]]);
  await expect(status).toContainText('not live', { timeout: 40000 });
  await expect(status).toContainText('did not answer with a GTFS-Realtime feed');
});

test('a click on a SensorThings sensor shows its readings and their history', async ({ page }) => {
  await serveEmptyServices(page);
  const time = (hoursAgo) => new Date(Date.now() - hoursAgo * 3600000).toISOString();
  const station = {
    '@iot.id': 1,
    name: 'Bridge',
    Locations: [{ location: { type: 'Point', coordinates: [10, 53.5] } }],
    Datastreams: [
      {
        '@iot.id': 5,
        name: 'Water temperature at the bridge',
        unitOfMeasurement: { name: 'degree Celsius', symbol: '°C' },
        ObservedProperty: { name: 'Water temperature' },
        Observations: [{ result: 4.5, phenomenonTime: time(0) }],
      },
    ],
  };
  await page.route(`${SERVICE}/Things?**`, (route) => route.fulfill({ json: { '@iot.count': 1, value: [station] } }));
  await page.route(`${SERVICE}/Datastreams(5)/Observations?**`, (route) =>
    route.fulfill({ json: { value: [4.5, 4, 3.5].map((result, hours) => ({ result, phenomenonTime: time(hours) })) } }),
  );
  await openLiveTab(page);
  await page.getByRole('combobox', { name: 'Kind of feed' }).click();
  await page.getByRole('option', { name: 'Sensors (OGC SensorThings)' }).click();
  await page.getByRole('textbox', { name: 'Address' }).fill(SERVICE);
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByTestId('live-feed-added')).toContainText('Added');
  await expect.poll(() => drawnPositions(page), { timeout: 20000 }).toEqual([[10, 53.5]]);

  await page.evaluate(async () => {
    const { toggleInspectPanel } = await import('/src/store/featurePicker.ts');
    toggleInspectPanel();
  });
  const place = await page.evaluate(() => {
    const map = window.__viewtopiaMap;
    const { x, y } = map.project([10, 53.5]);
    const { left, top } = map.getCanvas().getBoundingClientRect();
    return { x: left + x, y: top + y };
  });
  await page.mouse.click(place.x, place.y);
  const readings = page.getByTestId('sensor-readings');
  await expect(readings).toContainText('4.5 °C');
  // the reading is on the panel once
  await expect(page.getByText('Water temperature')).toHaveCount(1);
  await readings.getByRole('button', { name: 'History of Water temperature at the bridge' }).click();
  await expect(readings.getByTestId('sensor-history')).toBeVisible();
  await expect(readings).toContainText('from 3.5 °C to 4.5 °C');
});
