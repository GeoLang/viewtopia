import { readFileSync } from 'node:fs';
import { test, expect } from './console-guard';
import { openApp, openTool } from './panel-helpers';
import { serveEmptyServices } from './terrain-heights';

const BUILDING = readFileSync(new URL('fixtures/rooms-lshape-2020.glb', import.meta.url));
const TILESET_URL = 'https://models.example/rooms/tileset.json';
// east-north-up at 73.5 west, 45.5 north, 50 m above the ellipsoid
const PLACEMENT = [
  0.958819734868, 0.284015344704, 0, 0,
  -0.202574072177, 0.683878606553, 0.7009092643, 0,
  0.199068986306, -0.672045634963, 0.713250449154, 0,
  1271866.7895714985, -4293750.322666143, 4526504.868347489, 1,
];
const TILESET = {
  asset: { version: '1.1', gltfUpAxis: 'Z' },
  geometricError: 100,
  root: {
    transform: PLACEMENT,
    boundingVolume: { box: [0, 0, 0, 7.1, 0, 0, 0, 5.1, 0, 0, 0, 1.5] },
    geometricError: 0,
    refine: 'REPLACE',
    content: { uri: 'rooms.glb' },
  },
};

async function addBuilding(page) {
  await serveEmptyServices(page);
  await page.route('https://models.example/**', (route) => {
    const headers = { 'access-control-allow-origin': '*' };
    if (route.request().url() === TILESET_URL) return route.fulfill({ headers, json: TILESET });
    return route.fulfill({ headers, contentType: 'model/gltf-binary', body: BUILDING });
  });
  await openApp(page);
  await page.waitForFunction(() => !!window.__viewtopiaViewer && !!window.__viewtopiaRunAction);
  await page.evaluate(
    (url) => window.__viewtopiaRunAction({ name: 'data.add_tileset', args: { url, layer_name: 'Rooms' } }),
    TILESET_URL,
  );
}

const handlesOnScreen = (page) =>
  page.evaluate(() => {
    const { scene, canvas } = window.__viewtopiaViewer;
    const bounds = canvas.getBoundingClientRect();
    const { primitives } = scene;
    for (let index = 0; index < primitives.length; index += 1) {
      const points = primitives.get(index);
      if (points.length !== 7 || points.get(0).pixelSize === undefined) continue;
      return Array.from({ length: 7 }, (_, handle) => {
        const { position } = points.get(handle);
        const onEarth = position.clone();
        const matrix = points.modelMatrix;
        const { x, y, z } = position;
        onEarth.x = matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12];
        onEarth.y = matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13];
        onEarth.z = matrix[2] * x + matrix[6] * y + matrix[10] * z + matrix[14];
        const pixel = scene.cartesianToCanvasCoordinates(onEarth);
        return { x: pixel.x + bounds.left, y: pixel.y + bounds.top };
      });
    }
    return null;
  });

// the number of points of a grid over the canvas where the building is on top
const buildingCoverage = (page) =>
  page.evaluate(() => {
    const { scene, canvas } = window.__viewtopiaViewer;
    scene.render();
    let covered = 0;
    for (let x = 8; x < canvas.clientWidth; x += 48) {
      for (let y = 8; y < canvas.clientHeight; y += 48) {
        const picked = scene.pick({ x, y });
        if (picked?.primitive?.root) covered += 1;
      }
    }
    return covered;
  });

const cameraPosition = (page) =>
  page.evaluate(() => {
    const { x, y, z } = window.__viewtopiaViewer.camera.positionWC;
    return [x, y, z];
  });

const boxSize = async (page) =>
  (await page.getByTestId('clipping-box-size').textContent()).match(/[\d.]+/g).map(Number);

async function drag(page, from, to) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2);
  await page.mouse.move(to.x, to.y);
  await page.mouse.up();
}

test('a building is cut to a box whose faces are dragged', async ({ page }) => {
  await addBuilding(page);
  await expect.poll(() => buildingCoverage(page), { timeout: 60000 }).toBeGreaterThan(10);
  const whole = await buildingCoverage(page);

  await openTool(page, 'Analysis', 'Model Section');
  await page.getByRole('switch', { name: 'Clipping box' }).check();
  await expect(page.getByTestId('clipping-box-note')).toHaveText(
    'The box is on: only the part of Rooms inside it is drawn.',
  );
  expect(await boxSize(page)).toEqual([14.5, 10.5, 3.3]);
  expect(await buildingCoverage(page)).toBeGreaterThan(whole * 0.9);

  const camera = await cameraPosition(page);
  const [middle, , lowX] = await handlesOnScreen(page);
  await drag(page, lowX, middle);

  const [width, depth, height] = await boxSize(page);
  expect(width).toBeGreaterThan(6.5);
  expect(width).toBeLessThan(8.5);
  expect([depth, height]).toEqual([10.5, 3.3]);
  const cut = await buildingCoverage(page);
  expect(cut).toBeGreaterThan(whole * 0.2);
  expect(cut).toBeLessThan(whole * 0.8);

  const [boxMiddle] = await handlesOnScreen(page);
  await drag(page, boxMiddle, { x: boxMiddle.x - 60, y: boxMiddle.y });
  expect(await boxSize(page)).toEqual([width, depth, height]);
  const [movedMiddle] = await handlesOnScreen(page);
  expect(movedMiddle.x).toBeCloseTo(boxMiddle.x - 60, -1);
  const moved = await cameraPosition(page);
  for (const axis of [0, 1, 2]) expect(moved[axis]).toBeCloseTo(camera[axis], 3);

  await page.getByRole('button', { name: 'Whole layer' }).click();
  expect(await boxSize(page)).toEqual([14.5, 10.5, 3.3]);
  await drag(page, lowX, middle);
  await page.getByRole('switch', { name: 'Clipping box' }).uncheck();
  await expect(page.getByTestId('clipping-box-note')).toHaveCount(0);
  expect(await buildingCoverage(page)).toBe(whole);
  expect(await handlesOnScreen(page)).toBeNull();
});
