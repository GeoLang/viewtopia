import { writeFileSync } from 'node:fs';
import { test, expect } from '../console-guard';
import { MENU_ITEM, PANEL, openApp, openBasemapRendererControl } from '../panel-helpers';

const VIEW = { lon: 7.425, lat: 43.735, zoom: 15 };

const MAX_SNAP_CANDIDATE_VERTICES = 100_000;
const MAX_INDEX_BUILD_MS = 50;

const CANVAS = {
  maplibre: '#maplibre-container canvas',
  cesium: '#cesium-container canvas',
};

const SQUARE = [
  { x: 300, y: 300 },
  { x: 420, y: 300 },
  { x: 420, y: 420 },
  { x: 300, y: 420 },
];

async function useMapLibre(page) {
  await openBasemapRendererControl(page);
  await page.getByRole('textbox', { name: 'Renderer' }).click();
  await page.getByRole('option', { name: 'MapLibre' }).click();
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
  await page.evaluate(
    (v) => window.__viewtopiaMap.jumpTo({ center: [v.lon, v.lat], zoom: v.zoom }),
    VIEW,
  );
}

async function openSketching(page, tool) {
  await page.getByRole('button', { name: /^Plugins/ }).click();
  await page.getByRole('menuitem', { name: 'Advanced Sketching' }).click();
  const panel = page.locator('main [class*="mantine-Paper-root"]').filter({ hasText: 'Advanced Sketching' });
  await panel.getByRole('textbox', { name: 'Tool' }).click();
  await page.getByRole('option', { name: tool }).click();
  return panel;
}

async function pick(page, panel, select, option) {
  await panel.getByRole('textbox', { name: select }).click();
  await page.getByRole('option', { name: option }).click();
}

async function enableSnapping(page) {
  const panel = await openSketching(page, 'Configure Snapping');
  await panel.getByText('Snap while drawing').click();
  await expect(panel.getByLabel('Snap while drawing')).toBeChecked();
}

async function armDraw(page, shape) {
  const panel = page.locator(PANEL).filter({ hasText: 'Line Width' });
  if ((await panel.count()) === 0) {
    await page.getByRole('button', { name: 'Actions' }).click();
    await page.locator(MENU_ITEM).filter({ hasText: 'Draw' }).first().click();
  }
  await panel.getByText(shape, { exact: true }).click();
}

async function clickThrough(page, renderer, positions) {
  const box = await page.locator(CANVAS[renderer]).first().boundingBox();
  for (const [i, { x, y }] of positions.entries()) {
    await page.mouse.move(box.x + x, box.y + y);
    if (i === positions.length - 1) await page.mouse.dblclick(box.x + x, box.y + y);
    else await page.mouse.click(box.x + x, box.y + y);
  }
}

async function hover(page, renderer, { x, y }) {
  const box = await page.locator(CANVAS[renderer]).first().boundingBox();
  await page.mouse.move(box.x + x, box.y + y);
}

const lngLatsAt = (page, positions) =>
  page.evaluate(
    (points) =>
      points.map(({ x, y }) => {
        const { lng, lat } = window.__viewtopiaMap.unproject([x, y]);
        return [lng, lat];
      }),
    positions,
  );

const sourceFeatures = (page, source) =>
  page.evaluate(
    async (id) => (await window.__viewtopiaMap.getSource(id)?.getData())?.features ?? [],
    source,
  );

async function drawnGeometries(page, count) {
  await expect.poll(async () => (await sourceFeatures(page, 'draw-features')).length).toBe(count);
  return (await sourceFeatures(page, 'draw-features')).map((feature) => feature.geometry);
}

function closeToAll(positions) {
  return positions.map(([lng, lat]) => [expect.closeTo(lng, 7), expect.closeTo(lat, 7)]);
}

test('reshape replaces the drawn polygon, and undo restores it', async ({ page }) => {
  await openApp(page);
  await useMapLibre(page);

  await armDraw(page, 'Polygon');
  await clickThrough(page, 'maplibre', SQUARE);
  await armDraw(page, 'Line');
  const sketch = [
    { x: 340, y: 400 },
    { x: 340, y: 480 },
    { x: 380, y: 480 },
    { x: 380, y: 400 },
  ];
  await clickThrough(page, 'maplibre', sketch);
  const [square] = await drawnGeometries(page, 2);
  expect(square.coordinates[0]).toHaveLength(5);

  const panel = await openSketching(page, 'Reshape Boundary');
  await pick(page, panel, 'Feature to reshape', '#1 Polygon (4 pts)');
  await pick(page, panel, 'Reshape with line', '#2 LineString (4 pts)');
  await panel.getByRole('button', { name: 'Apply Tool' }).click();
  await expect(panel.getByText(/Reshaped: 4 → 8 vertices, area \+/)).toBeVisible();

  const [reshaped] = await drawnGeometries(page, 2);
  const ring = reshaped.coordinates[0];
  expect(ring).toHaveLength(9);
  for (const corner of closeToAll(await lngLatsAt(page, [...SQUARE, sketch[1], sketch[2]]))) {
    expect(ring).toContainEqual(corner);
  }

  await panel.getByRole('button', { name: 'Undo last edit' }).click();
  await expect
    .poll(async () => (await sourceFeatures(page, 'draw-features'))[0].geometry.coordinates[0].length)
    .toBe(5);
});

test('drawing snaps to a polygon vertex and closes on the first vertex', async ({ page }) => {
  await openApp(page);
  await useMapLibre(page);
  await armDraw(page, 'Polygon');
  await clickThrough(page, 'maplibre', SQUARE);
  const [square] = await drawnGeometries(page, 1);
  const corner = square.coordinates[0][0];

  await enableSnapping(page);
  await armDraw(page, 'Line');
  const besideCorner = { x: SQUARE[0].x - 4, y: SQUARE[0].y };
  await expect(async () => {
    await hover(page, 'maplibre', { x: besideCorner.x - 40, y: besideCorner.y });
    await hover(page, 'maplibre', besideCorner);
    const [marker] = await sourceFeatures(page, 'draw-snap-point');
    expect(marker?.geometry.coordinates).toEqual(corner);
  }).toPass({ timeout: 30000 });
  await clickThrough(page, 'maplibre', [besideCorner, { x: 200, y: 200 }]);
  const [, line] = await drawnGeometries(page, 2);
  expect(line.coordinates).toHaveLength(2);
  expect(line.coordinates[0]).toEqual(corner);

  await armDraw(page, 'Polygon');
  const triangle = [
    { x: 150, y: 480 },
    { x: 240, y: 480 },
    { x: 240, y: 560 },
  ];
  await clickThrough(page, 'maplibre', [...triangle, { x: 154, y: 480 }]);
  const [, , closed] = await drawnGeometries(page, 3);
  expect(closed.coordinates[0]).toHaveLength(4);
  expect(closed.coordinates[0]).toEqual(closeToAll(await lngLatsAt(page, [...triangle, triangle[0]])));
});

test('drawing on the Cesium globe snaps to a polygon vertex', async ({ page }) => {
  await openApp(page);
  await page.evaluate((v) => {
    const { camera, scene } = window.__viewtopiaViewer;
    camera.setView({
      destination: scene.globe.ellipsoid.cartographicToCartesian({
        longitude: (v.lon * Math.PI) / 180,
        latitude: (v.lat * Math.PI) / 180,
        height: 2000,
      }),
    });
  }, VIEW);
  await armDraw(page, 'Polygon');
  await clickThrough(page, 'cesium', SQUARE);
  await enableSnapping(page);
  await armDraw(page, 'Point');

  const besideCorner = { x: SQUARE[0].x - 4, y: SQUARE[0].y };
  const shownMarkers = () =>
    page.evaluate(() => (window.__viewtopiaViewer.entities.getById('draw-snap-point') ? 1 : 0));
  await expect(async () => {
    await hover(page, 'cesium', { x: besideCorner.x - 40, y: besideCorner.y });
    await hover(page, 'cesium', besideCorner);
    await page.waitForTimeout(200);
    expect(await shownMarkers()).toBe(1);
  }).toPass({ timeout: 60000 });
  const box = await page.locator(CANVAS.cesium).first().boundingBox();
  await page.mouse.click(box.x + besideCorner.x, box.y + besideCorner.y);

  const drawn = () =>
    page.evaluate(() => {
      const { entities, clock } = window.__viewtopiaViewer;
      const shapes = entities.values.filter((entity) => /^draw-[0-9a-f]{8}-/.test(entity.id));
      const xyz = ({ x, y, z }) => [x, y, z];
      const polygon = shapes.find((entity) => entity.polygon);
      const point = shapes.find((entity) => entity.point);
      return {
        corner: polygon && xyz(polygon.polygon.hierarchy.getValue(clock.currentTime).positions[0]),
        point: point && xyz(point.position.getValue(clock.currentTime)),
      };
    });
  await expect.poll(async () => Boolean((await drawn()).point)).toBe(true);
  const { corner, point } = await drawn();
  expect(point).toEqual(corner);
});

const PARCEL_BRANCH = '/api/v1/branches/parcel-branch';

function polygonWkb(ring) {
  const bytes = Buffer.alloc(13 + ring.length * 16);
  bytes.writeUInt8(1, 0);
  bytes.writeUInt32LE(3, 1);
  bytes.writeUInt32LE(1, 5);
  bytes.writeUInt32LE(ring.length, 9);
  ring.flat().forEach((ordinate, i) => bytes.writeDoubleLE(ordinate, 13 + i * 8));
  return bytes;
}

async function serveParcel(page, ring) {
  let geometry = polygonWkb(ring);
  const properties = { name: 'corner lot' };
  const answers = {
    '/api/v1/datasets': () => [{ id: 'parcels', name: 'parcels' }],
    '/api/v1/datasets/parcels/branches': () => [{ id: 'parcel-branch', name: 'main' }],
    [`${PARCEL_BRANCH}/features`]: () => ({
      features: [{ id: 'lot', geometry_wkb: [...geometry], properties }],
    }),
    [`${PARCEL_BRANCH}/features/lot`]: () => ({
      feature_id: 'lot',
      geometry_wkb_hex: geometry.toString('hex'),
      properties,
    }),
    [`${PARCEL_BRANCH}/commit`]: (request) => {
      geometry = Buffer.from(request.postDataJSON().operations[0].geometry_wkb_hex, 'hex');
      return {};
    },
  };
  await page.route(
    (url) => url.pathname in answers,
    (route) => route.fulfill({ json: answers[new URL(route.request().url()).pathname](route.request()) }),
  );
  return {
    vertex: (index) => [geometry.readDoubleLE(13 + index * 16), geometry.readDoubleLE(21 + index * 16)],
  };
}

test('a vertex dragged on the Cesium globe snaps to a drawn vertex', async ({ page }) => {
  await openApp(page);
  await page.evaluate((v) => {
    const { camera, scene } = window.__viewtopiaViewer;
    camera.setView({
      destination: scene.globe.ellipsoid.cartographicToCartesian({
        longitude: (v.lon * Math.PI) / 180,
        latitude: (v.lat * Math.PI) / 180,
        height: 2000,
      }),
    });
  }, VIEW);
  await armDraw(page, 'Polygon');
  await clickThrough(page, 'cesium', SQUARE);
  await enableSnapping(page);

  const parcelCorners = [
    { x: 150, y: 480 },
    { x: 240, y: 480 },
    { x: 240, y: 560 },
  ];
  const parcel = await page.evaluate((corners) => {
    const { camera, scene } = window.__viewtopiaViewer;
    return corners.map((corner) => {
      const { ellipsoid } = scene.globe;
      const { longitude, latitude } = ellipsoid.cartesianToCartographic(camera.pickEllipsoid(corner, ellipsoid));
      return [(longitude * 180) / Math.PI, (latitude * 180) / Math.PI];
    });
  }, parcelCorners);
  const saved = await serveParcel(page, [...parcel, parcel[0]]);

  await page.getByRole('button', { name: 'Actions' }).click();
  await page.locator(MENU_ITEM).filter({ hasText: 'Dataset Editor' }).first().click();
  await page.getByPlaceholder('Pick a dataset').click();
  await page.getByRole('option', { name: 'parcels' }).click();
  await page.getByTestId('dataset-editor-feature').click();
  await page.getByTestId('dataset-editor-edit-vertices').click();

  const positions = () =>
    page.evaluate(() => {
      const { entities, clock } = window.__viewtopiaViewer;
      const xyz = ({ x, y, z }) => [x, y, z];
      const dragged = entities.getById('draw-vertex-[0,1]');
      const square = entities.values.find((entity) => /^draw-[0-9a-f]{8}-/.test(entity.id) && entity.polygon);
      return {
        dragged: dragged && xyz(dragged.position.getValue(clock.currentTime)),
        corner: xyz(square.polygon.hierarchy.getValue(clock.currentTime).positions[0]),
        isSnapped: Boolean(entities.getById('draw-snap-point')),
      };
    });
  await expect.poll(async () => Boolean((await positions()).dragged)).toBe(true);

  const besideCorner = { x: SQUARE[0].x - 4, y: SQUARE[0].y };
  await expect(async () => {
    await hover(page, 'cesium', parcelCorners[1]);
    await page.mouse.down();
    await hover(page, 'cesium', { x: besideCorner.x - 40, y: besideCorner.y });
    await hover(page, 'cesium', besideCorner);
    await expect.poll(async () => (await positions()).isSnapped, { timeout: 2000 }).toBe(true);
  }).toPass({ timeout: 60000 });
  await page.mouse.up();

  await expect.poll(async () => (await positions()).isSnapped).toBe(false);
  const { dragged, corner } = await positions();
  expect(dragged).toEqual(corner);

  await page.getByTestId('dataset-editor-commit').click();
  await expect(page.getByTestId('dataset-editor-commit')).toBeDisabled();
  const savedCorner = await page.evaluate(([longitude, latitude]) => {
    const { x, y, z } = window.__viewtopiaViewer.scene.globe.ellipsoid.cartographicToCartesian({
      longitude: (longitude * Math.PI) / 180,
      latitude: (latitude * Math.PI) / 180,
      height: 0,
    });
    return [x, y, z];
  }, saved.vertex(1));
  expect(savedCorner).toEqual(corner.map((ordinate) => expect.closeTo(ordinate, 5)));
  expect(saved.vertex(0)).toEqual(parcel[0]);
});

test('the snap index builds within its time limit at the vertex limit', async ({ page }, testInfo) => {
  await openApp(page);
  await useMapLibre(page);
  await enableSnapping(page);

  const dataTransfer = await page.evaluateHandle(
    ({ view, vertexCount }) => {
      const verticesPerLine = 100;
      const features = Array.from({ length: vertexCount / verticesPerLine }, (_, row) => ({
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: Array.from({ length: verticesPerLine }, (_, i) => [
            view.lon + i * 1e-4,
            view.lat + row * 1e-5 + Math.sin(i) * 1e-5,
          ]),
        },
      }));
      const transfer = new DataTransfer();
      transfer.items.add(
        new File([JSON.stringify({ type: 'FeatureCollection', features })], 'dense.geojson', {
          type: 'application/geo+json',
        }),
      );
      return transfer;
    },
    { view: VIEW, vertexCount: MAX_SNAP_CANDIDATE_VERTICES },
  );
  await page.dispatchEvent('body', 'drop', { dataTransfer });
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          Object.keys(window.__viewtopiaMap.getStyle()?.sources ?? {}).some((id) =>
            id.startsWith('agent-layer-'),
          ),
        ),
      { timeout: 60000 },
    )
    .toBe(true);
  await page.waitForFunction(() => !window.__viewtopiaMap.isMoving() && window.__viewtopiaMap.loaded(), null, {
    timeout: 60000,
  });
  await armDraw(page, 'Line');

  const buildDurations = () =>
    page.evaluate(() =>
      performance.getEntriesByName('snap-index-build').map((entry) => entry.duration),
    );
  await expect.poll(async () => (await buildDurations()).length, { timeout: 30000 }).toBeGreaterThan(0);
  await page.evaluate(() => performance.clearMeasures('snap-index-build'));
  for (let build = 1; build <= 5; build += 1) {
    await page.evaluate(() => window.__viewtopiaMap.panBy([1, 0], { animate: false }));
    await expect.poll(async () => (await buildDurations()).length, { timeout: 30000 }).toBe(build);
  }

  const durations = await buildDurations();
  const median = [...durations].sort((a, b) => a - b)[2];
  const measurement = testInfo.outputPath('snap-index-build.json');
  writeFileSync(
    measurement,
    JSON.stringify({ vertices: MAX_SNAP_CANDIDATE_VERTICES, median, durations }),
  );
  await testInfo.attach('snap-index-build', { path: measurement, contentType: 'application/json' });
  expect(median).toBeLessThan(MAX_INDEX_BUILD_MS);
});
