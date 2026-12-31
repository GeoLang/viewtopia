import { deflateSync, crc32 } from 'node:zlib';
import { test, expect } from './console-guard';
import { MAP_CARD, openMapCardTab, openTool, PANEL } from './panel-helpers';
import { serveEmptyServices } from './terrain-heights';

const CENTER = [7.45, 43.75];
const square = (half) => {
  const [west, south, east, north] = [CENTER[0] - half, CENTER[1] - half, CENTER[0] + half, CENTER[1] + half];
  return [[west, south], [east, south], [east, north], [west, north], [west, south]];
};
const area = (name, half, color) => ({
  name: `${name}.geojson`,
  mimeType: 'application/geo+json',
  buffer: Buffer.from(
    JSON.stringify({
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: { fill: color, stroke: color }, geometry: { type: 'Polygon', coordinates: [square(half)] } }],
    }),
  ),
});

function tile(color) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const checksum = Buffer.alloc(4);
    checksum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, checksum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(256, 0);
  header.writeUInt32BE(256, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(256 * 3, Buffer.from(color))]);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(Array(256).fill(row)))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

async function openMap(page) {
  await serveEmptyServices(page);
  for (const [name, color] of Object.entries({ green: [0, 255, 0], crimson: [255, 0, 0] })) {
    await page.route(`https://tiles.example.com/${name}/**`, (route) => route.fulfill({ contentType: 'image/png', body: tile(color) }));
  }
  await page.goto('/');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
}

async function importAreas(page, ...areas) {
  await openTool(page, 'Data', 'Data Sources');
  const panel = page.locator(PANEL).filter({ hasText: 'Data Sources' });
  await panel.getByRole('tab', { name: 'Files' }).click();
  for (const file of areas) {
    await panel.locator('input[type="file"]:not([webkitdirectory])').setInputFiles(file);
    await expect(panel.getByTestId('import-status')).toHaveText(`${file.name}: 1 features`);
  }
  return panel;
}

async function addTiles(panel, name) {
  await panel.getByRole('tab', { name: 'Services' }).click();
  await panel.getByPlaceholder('Layer name').fill(`${name} tiles`);
  await panel.getByPlaceholder('Service URL').fill(`https://tiles.example.com/${name.toLowerCase()}/{z}/{x}/{y}.png`);
  await panel.getByLabel('Type').first().click();
  await panel.page().getByRole('option', { name: /XYZ/ }).click();
  await panel.getByRole('button', { name: /^Add/ }).click();
}

const rows = (page) => page.locator(MAP_CARD).getByTestId('ordered-layer');
const handle = (page, name) => page.getByRole('button', { name: `Move ${name}` });

async function makeOpaque(page, name) {
  const row = rows(page).filter({ hasText: name });
  await row.getByTestId('agent-layer-chevron').click();
  await row.getByRole('slider').press('End');
  await row.getByTestId('agent-layer-chevron').click();
}

async function dragOver(page, name, target) {
  const from = await handle(page, name).boundingBox();
  const to = await rows(page).filter({ hasText: target }).boundingBox();
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 10, to.y + 4, { steps: 5 });
  await page.mouse.up();
}

async function colorAt(page, { x, y }) {
  const picture = (await page.screenshot({ clip: { x: x - 1, y: y - 1, width: 3, height: 3 } })).toString('base64');
  const [red, green, blue] = await page.evaluate(async (base64) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
    const context = new OffscreenCanvas(3, 3).getContext('2d');
    context.drawImage(bitmap, 0, 0);
    return [...context.getImageData(1, 1, 1, 1).data];
  }, picture);
  const channels = Object.entries({ red, green, blue });
  const strong = channels.filter(([, value]) => value > 200);
  const isPure = strong.length === 1 && channels.filter(([, value]) => value > 60).length === 1;
  return isPure ? strong[0][0] : `${red},${green},${blue}`;
}

const centerOf = {
  maplibre: (page) =>
    page.evaluate((center) => {
      const { x, y } = window.__viewtopiaMap.project(center);
      const { left, top } = window.__viewtopiaMap.getCanvas().getBoundingClientRect();
      return { x: left + x, y: top + y };
    }, CENTER),
  leaflet: (page) =>
    page.evaluate(([lng, lat]) => {
      const map = window.__viewtopiaLeaflet;
      const { x, y } = map.latLngToContainerPoint([lat, lng]);
      const { left, top } = map.getContainer().getBoundingClientRect();
      return { x: left + x, y: top + y };
    }, CENTER),
};

const expectCenter = (page, map, color) =>
  expect.poll(async () => colorAt(page, await centerOf[map](page)), { timeout: 20000 }).toBe(color);
const expectList = (page, names) =>
  expect.poll(async () => (await rows(page).allInnerTexts()).map((text) => text.split('\n')[0].replace('.geojson', ''))).toEqual(names);

async function openThreeLayers(page) {
  await openMap(page);
  const panel = await importAreas(page, area('Red', 0.02, '#ff0000'), area('Blue', 0.01, '#0000ff'));
  await addTiles(panel, 'Green');
  await panel.getByRole('button', { name: /close/i }).first().click();
  await openMapCardTab(page, /^Layers/);
  await makeOpaque(page, 'Red');
  await makeOpaque(page, 'Blue');
}

test('the layer list is the drawing order of both maps, by mouse and by keyboard', async ({ page }, testInfo) => {
  await openThreeLayers(page);
  await expectList(page, ['Blue', 'Red', 'Green tiles']);
  await expectCenter(page, 'maplibre', 'blue');

  await dragOver(page, 'Green tiles', 'Blue');
  await expectList(page, ['Green tiles', 'Blue', 'Red']);
  await expectCenter(page, 'maplibre', 'green');

  await handle(page, 'Red').press('ArrowUp');
  await expect(handle(page, 'Red')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expectList(page, ['Red', 'Green tiles', 'Blue']);
  await expectCenter(page, 'maplibre', 'red');
  await page.screenshot({ path: testInfo.outputPath('maplibre.png') });

  await page.getByRole('tab', { name: 'Map', exact: true }).click();
  await page.getByRole('tab', { name: '2D Map' }).click();
  await page.waitForFunction(() => window.__viewtopiaLeaflet);
  await expectCenter(page, 'leaflet', 'red');
  await dragOver(page, 'Blue', 'Red');
  await expectList(page, ['Blue', 'Red', 'Green tiles']);
  await expectCenter(page, 'leaflet', 'blue');
  await page.screenshot({ path: testInfo.outputPath('leaflet.png') });
});

test('undo brings back a removed layer, a place and a style', async ({ page }, testInfo) => {
  await openThreeLayers(page);
  await dragOver(page, 'Green tiles', 'Red');
  await expectList(page, ['Blue', 'Green tiles', 'Red']);

  await rows(page).filter({ hasText: 'Blue' }).getByTestId('agent-layer-chevron').click();
  await rows(page).filter({ hasText: 'Blue' }).getByRole('button', { name: 'Remove', exact: true }).click();
  await expectList(page, ['Green tiles', 'Red']);
  await expectCenter(page, 'maplibre', 'green');

  await page.keyboard.press('Control+z');
  await expectList(page, ['Blue', 'Green tiles', 'Red']);
  await expectCenter(page, 'maplibre', 'blue');
  await page.keyboard.press('Control+z');
  await expectList(page, ['Blue', 'Red', 'Green tiles']);

  const undo = page.getByRole('button', { name: 'Undo your last change' });
  await undo.click();
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(undo).toBeDisabled();
  await expect.poll(async () => colorAt(page, await centerOf.maplibre(page))).not.toBe('blue');
  await page.screenshot({ path: testInfo.outputPath('undone.png') });

  for (let step = 0; step < 4; step += 1) await page.keyboard.press('Control+Shift+z');
  await expectList(page, ['Green tiles', 'Red']);
  await expectCenter(page, 'maplibre', 'green');
});

test('the order comes back with a saved project', async ({ page }) => {
  await openThreeLayers(page);
  await dragOver(page, 'Green tiles', 'Blue');
  const saved = await page.evaluate(async () => {
    const { serializeProject } = await import('/src/features/project/projectFile.ts');
    return JSON.stringify(serializeProject('order'));
  });
  await page.reload();
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
  await page.evaluate(async (text) => {
    const { applyProject, parseProject } = await import('/src/features/project/projectFile.ts');
    applyProject(parseProject(text));
  }, saved);
  await openMapCardTab(page, /^Layers/);
  await expectList(page, ['Green tiles', 'Blue', 'Red']);
  await expectCenter(page, 'maplibre', 'green');
});

test('the globe draws services in the listed order, and says what has none', async ({ page }, testInfo) => {
  await openMap(page);
  const panel = await importAreas(page, area('Blue', 0.01, '#0000ff'));
  await addTiles(panel, 'Green');
  await addTiles(panel, 'Crimson');
  await panel.getByRole('button', { name: /close/i }).first().click();
  await openMapCardTab(page, /^Layers/);
  await expect(page.getByTestId('globe-order-note')).toHaveCount(0);

  await page.getByRole('button', { name: 'Basemap & renderer' }).click();
  await page.locator('input[value="MapLibre"]').first().click();
  await page.getByRole('option', { name: 'CesiumJS', exact: true }).click();
  await expect(page.getByTestId('globe-order-note')).toContainText('beneath features');
  const besideArea = { x: 1100, y: 400 };
  await expect.poll(() => colorAt(page, besideArea), { timeout: 60000 }).toBe('red');
  await dragOver(page, 'Green tiles', 'Crimson tiles');
  await expectList(page, ['Blue', 'Green tiles', 'Crimson tiles']);
  await expect.poll(() => colorAt(page, besideArea), { timeout: 60000 }).toBe('green');
  await page.screenshot({ path: testInfo.outputPath('globe.png') });
});
