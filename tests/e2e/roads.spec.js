import { test, expect } from './console-guard';
import { openTool } from './panel-helpers';

const BOOT_TIMEOUT = 60_000;

const json = (route, body) =>
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

const ANSWERS = {
  '/api/match': {
    distance_m: 2412.5,
    mean_distance_from_road_m: 3.4,
    points_without_road: 0,
    gap_count: 0,
    roads: [
      { name: 'King Street West', road_class: 'secondary', distance_m: 1612.5, lines: [[[43.646, -79.4], [43.649, -79.38]]] },
      { name: null, road_class: 'service', distance_m: 800, lines: [[[43.649, -79.38], [43.656, -79.383]]] },
    ],
  },
  '/api/network/busiest-roads': {
    junctions: 390770,
    sampled_starts: 128,
    roads: [
      { name: 'Highway 401', road_class: 'motorway', share_of_trips: 0.21, distance_m: 900, line: [[43.64, -79.42], [43.65, -79.4]] },
      { name: 'Highway 427', road_class: 'motorway', share_of_trips: 0.12, distance_m: 700, line: [[43.65, -79.4], [43.66, -79.38]] },
    ],
  },
  '/api/network/cut-off-roads': {
    main_part_m: 9000000,
    part_count: 1,
    service_only_part_count: 4,
    cut_off_m: 420,
    parts: [{ longest_named_road: 'Island Road', junctions: 3, distance_m: 420, lines: [[[43.62, -79.38], [43.62, -79.375]]] }],
  },
};

const drawnRoads = (page, layer) =>
  page.evaluate((prefix) => {
    const map = window.__viewtopiaMap;
    const id = Object.keys(map.getStyle().sources).find((source) => source.startsWith(`agent-layer-${prefix}`));
    if (!id) return [];
    return map.getSource(id).serialize().data.features.map(({ properties }) => properties.road);
  }, layer);

test.beforeEach(async ({ page }) => {
  await page.route(
    (url) => /^\/(api|agora|agent|tiles)\//.test(url.pathname),
    (route, request) => {
      const { pathname } = new URL(request.url());
      if (ANSWERS[pathname]) return json(route, ANSWERS[pathname]);
      if (pathname === '/agent/models') return json(route, { active: null, profiles: [] });
      if (pathname === '/agent/sessions/new') return json(route, { id: 's-1', name: 'Session 1' });
      return json(route, []);
    },
  );
  await page.addInitScript(() => {
    localStorage.setItem('viewtopia-first-run', 'dismissed');
    localStorage.setItem('viewtopia-tour-done', '1');
  });
  await page.goto('/');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: BOOT_TIMEOUT });
});

test('an imported track is put on roads and drawn', async ({ page }) => {
  await openTool(page, 'Data', 'Tracks');
  const panel = page.getByTestId('tracks-panel');
  await panel.locator('input[type="file"]').setInputFiles({
    name: 'van.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('lat,lon\n43.646,-79.4\n43.656,-79.383\n'),
  });
  const request = page.waitForRequest('**/api/match');
  await panel.getByRole('button', { name: 'Put on roads' }).click();
  expect((await request).postDataJSON().trace).toHaveLength(2);

  const result = panel.getByTestId('track-roads');
  await expect(result).toContainText('Driven on roads2.413 km');
  await expect(result).toContainText('Unnamed (service)0.800');
  await expect.poll(() => drawnRoads(page, 'track-roads')).toEqual(['King Street West', 'Unnamed (service)']);
  const download = page.waitForEvent('download');
  await result.getByRole('button', { name: 'Download CSV' }).click();
  expect((await download).suggestedFilename()).toBe('track-roads.csv');
});

test('the busiest and the cut off public roads are listed and drawn', async ({ page }) => {
  await openTool(page, 'Analysis', 'Networks');
  const panel = page.getByTestId('networks-panel');
  await panel.getByRole('tab', { name: 'Public roads' }).click();
  await panel.getByRole('button', { name: 'Calculate' }).click();
  await expect(panel.getByTestId('public-roads-result')).toContainText('Highway 40121.0 %');
  await expect.poll(() => drawnRoads(page, 'public-roads-result')).toEqual(['Highway 427', 'Highway 401']);

  await panel.getByRole('combobox', { name: 'Find' }).click();
  await page.getByRole('option', { name: 'Roads cut off from the rest' }).click();
  await panel.getByRole('button', { name: 'Calculate' }).click();
  await panel.getByRole('cell', { name: 'Island Road' }).click();
  await expect.poll(() => drawnRoads(page, 'public-roads-result')).toEqual(['Island Road']);
  await expect.poll(() => page.evaluate(() => window.__viewtopiaMap.getCenter().lat)).toBeCloseTo(43.62, 2);
});

test('distances between two features are measured in the toolbox worker', async ({ page }) => {
  await page.evaluate(() =>
    window.__viewtopiaRunAction({
      name: 'data.add_geojson',
      args: {
        layer_name: 'Cities',
        geojson: {
          type: 'FeatureCollection',
          features: [
            { type: 'Feature', properties: { name: 'Toronto' }, geometry: { type: 'Point', coordinates: [-79.38, 43.65] } },
            { type: 'Feature', properties: { name: 'Ottawa' }, geometry: { type: 'Point', coordinates: [-75.7, 45.42] } },
          ],
        },
      },
    }),
  );
  await openTool(page, 'Data', 'Geoprocessing');
  const choose = async (label, option) => {
    await page.getByRole('combobox', { name: label, exact: true }).click();
    await page.getByRole('option', { name: option, exact: true }).click();
  };
  await choose('Tool', 'Distances between features');
  await choose('Input layer', 'Cities');
  await page.getByRole('button', { name: 'Run tool' }).click();
  await expect(page.getByText('Distances between features: 1 features')).toBeVisible();
  await page.getByRole('button', { name: 'Add as layer' }).click();
  // pyproj: 352416.37 m
  await expect
    .poll(() =>
      page.evaluate(() => {
        const map = window.__viewtopiaMap;
        return Object.keys(map.getStyle().sources)
          .filter((id) => id.startsWith('agent-layer-'))
          .flatMap((id) => map.getSource(id).serialize().data.features)
          .map(({ properties }) => properties.distance_m)
          .filter(Boolean);
      }),
    )
    .toEqual([352416.37]);
});
