import { readFile } from 'node:fs/promises';
import { test, expect } from './console-guard';
import { MENU_ITEM, PANEL, openApp } from './panel-helpers';

const CREDIT = 'Contains information licensed under the Open Government Licence – Toronto';
const PARCELS = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { ptolemy_attribution: CREDIT },
      geometry: { type: 'Point', coordinates: [-79.38, 43.65] },
    },
  ],
};
const SESSION = {
  id: 'flythrough-credit-session',
  name: 'Session 1',
  messages: [
    {
      id: 'a1',
      role: 'assistant',
      content: 'Exported the parcels.',
      timestamp: 1,
      mapSpec: { type: 'map', layers: [{ name: 'Parcels', file: 'outputs/parcels.gpkg' }] },
    },
  ],
  createdAt: 1,
  updatedAt: 1,
};

const moveCamera = (page, longitude) =>
  page.evaluate(
    (degrees) => {
      const { camera, scene } = window.__viewtopiaViewer;
      const position = scene.globe.ellipsoid.cartographicToCartesian({
        longitude: (degrees * Math.PI) / 180,
        latitude: (43.65 * Math.PI) / 180,
        height: 1500,
      });
      camera.setView({ destination: position });
    },
    longitude,
  );

const bottomEdgeOf = (page, video, mimeType) =>
  page.evaluate(
    async ({ base64, type }) => {
      const element = document.createElement('video');
      element.muted = true;
      element.src = `data:${type};base64,${base64}`;
      await new Promise((resolve, reject) => {
        element.onloadeddata = resolve;
        element.onerror = () => reject(new Error(element.error.message));
      });
      const canvas = document.createElement('canvas');
      canvas.width = element.videoWidth;
      canvas.height = element.videoHeight;
      const context = canvas.getContext('2d');
      await new Promise((resolve) => {
        element.onended = resolve;
        void element.play();
      });
      context.drawImage(element, 0, 0);
      const shares = (left, top, width, height) => {
        const { data } = context.getImageData(left, top, width, height);
        let white = 0;
        let dark = 0;
        for (let index = 0; index < data.length; index += 4) {
          const level = (data[index] + data[index + 1] + data[index + 2]) / 3;
          if (level > 200) white += 1;
          if (level < 120) dark += 1;
        }
        return { white: white / (width * height), dark: dark / (width * height) };
      };
      const { width, height } = canvas;
      return {
        credit: shares(width - 200, height - 18, 194, 14),
        beside: shares(20, height - 18, 194, 14),
      };
    },
    { base64: video.toString('base64'), type: mimeType },
  );

test('a flythrough video has the credit of an exported ptolemy layer', async ({ page }) => {
  await page.route('**/agent/geojson/parcels.gpkg', (route) => route.fulfill({ json: PARCELS }));
  await page.addInitScript((session) => {
    localStorage.setItem(
      'viewtopia-chat',
      JSON.stringify({ state: { sessions: [session], activeSessionId: session.id }, version: 0 }),
    );
  }, SESSION);
  await openApp(page);
  await page.getByRole('button', { name: 'Show chat' }).click();
  await page.getByTitle('Click to replay this result on the map').click();
  await expect(page.getByTestId('dataset-attributions')).toHaveText(CREDIT, { timeout: 30000 });

  await page.getByRole('button', { name: 'Tools' }).click();
  await page.locator(MENU_ITEM).getByText('Flythrough', { exact: true }).click();
  const panel = page.locator(PANEL).filter({ hasText: 'Flythrough' });
  for (const longitude of [-79.385, -79.38]) {
    await moveCamera(page, longitude);
    await panel.getByRole('button', { name: 'Add Waypoint Here' }).click();
  }
  await panel.getByText('Record Video').click();
  const downloading = page.waitForEvent('download', { timeout: 90000 });
  await panel.getByRole('button', { name: 'Play' }).click();
  const download = await downloading;
  const video = await readFile(await download.path());

  const mimeType = download.suggestedFilename().endsWith('.mp4') ? 'video/mp4' : 'video/webm';
  const { credit, beside } = await bottomEdgeOf(page, video, mimeType);
  expect(credit.white).toBeGreaterThan(0.5);
  expect(credit.dark).toBeGreaterThan(0.02);
  expect(beside.white).toBeLessThan(0.5);
});
