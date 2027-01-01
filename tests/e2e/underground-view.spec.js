import { test, expect } from './console-guard';
import { openMapCardTab, openTool } from './panel-helpers';
import { serveEmptyServices } from './terrain-heights';

const PIPE = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { depth: 12 },
      geometry: { type: 'LineString', coordinates: [[7.45, 43.55], [7.46, 43.55]] },
    },
  ],
};

const ground = (page) =>
  page.evaluate(() => {
    const { scene, camera } = window.__viewtopiaViewer;
    return {
      seeThrough: scene.globe.translucency.enabled,
      opacity: scene.globe.translucency.frontFaceAlphaByDistance?.farValue,
      depthTest: scene.globe.depthTestAgainstTerrain,
      collision: scene.screenSpaceCameraController.enableCollisionDetection,
      height: camera.positionCartographic.height,
    };
  });

const pipeHeight = (page) =>
  page.evaluate(() => {
    const { dataSources, scene } = window.__viewtopiaViewer;
    const line = dataSources.get(0)?.entities.values.find((entity) => entity.polyline);
    if (!line) return null;
    return scene.globe.ellipsoid.cartesianToCartographic(line.polyline.positions.getValue()[0]).height;
  });

test('a pipe is drawn at its depth, and the camera goes below the ground and comes back', async ({ page }) => {
  await serveEmptyServices(page);
  await page.addInitScript(() => localStorage.setItem('viewtopia-first-run', 'dismissed'));
  await page.goto('/');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });

  await openTool(page, 'Analysis', 'Underground');
  const toggle = page.getByRole('switch', { name: 'See-through ground' });
  await toggle.click({ force: true });
  await page.waitForFunction(() => !!window.__viewtopiaViewer, null, { timeout: 60000 });
  await page.evaluate(() => {
    window.__viewtopiaViewer.resolutionScale = 0.5;
  });
  await expect.poll(() => ground(page)).toMatchObject({ seeThrough: true, depthTest: true, collision: false });
  expect((await ground(page)).opacity).toBeCloseTo(0.3);

  await page.evaluate(async (geojson) => {
    const { useAgentLayerStore } = await import('/src/store/agentLayers.ts');
    useAgentLayerStore.getState().addLayer({ id: 'pipe', name: 'Pipe', geojson }, false);
  }, PIPE);
  await expect.poll(() => pipeHeight(page)).toBeCloseTo(0, 3);
  await openMapCardTab(page, 'Layers');
  await page.getByTestId('agent-layer-row').click();
  await page.getByRole('combobox', { name: 'Height of lines on the globe' }).click();
  await page.getByRole('option', { name: 'Metres below the ground: depth' }).click();
  await expect.poll(() => pipeHeight(page)).toBeCloseTo(-12, 3);

  const goBelow = () =>
    page.evaluate(() => {
      const { camera, scene } = window.__viewtopiaViewer;
      const longitude = (7.455 * Math.PI) / 180;
      const latitude = (43.549 * Math.PI) / 180;
      // cesium moves the camera back when a flight is still running
      camera.cancelFlight();
      camera.setView({
        destination: scene.globe.ellipsoid.cartographicToCartesian({ longitude, latitude, height: -40 }),
        orientation: { heading: 0, pitch: 0.3, roll: 0 },
      });
    });
  await goBelow();
  await expect(page.getByTestId('underground-depth')).toHaveText('The camera is 40 m below the surface.', { timeout: 60000 });
  expect((await ground(page)).height).toBeCloseTo(-40, 1);
  await page.getByRole('button', { name: 'Return to the surface' }).click();
  await expect(page.getByTestId('underground-badge')).toHaveCount(0, { timeout: 30000 });
  await expect.poll(async () => (await ground(page)).height, { timeout: 30000 }).toBeCloseTo(300, 0);

  await goBelow();
  await expect(page.getByTestId('underground-badge')).toBeVisible({ timeout: 60000 });
  await toggle.click({ force: true });
  await expect.poll(async () => (await ground(page)).height, { timeout: 30000 }).toBeCloseTo(300, 0);
  expect(await ground(page)).toMatchObject({ seeThrough: false, depthTest: false, collision: true });
});
