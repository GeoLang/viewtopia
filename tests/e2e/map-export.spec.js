import { readFile } from 'node:fs/promises';
import { test, expect } from './console-guard';
import { openApp, openTool } from './panel-helpers';

const TILE_COLOR = [40, 120, 200];
const PARCEL_COLOR = [255, 0, 0];
const VIEW = { longitude: -79.38, latitude: 43.65, zoom: 14 };

test.use({ deviceScaleFactor: 2 });

const solidTile = (page) =>
  page.evaluate((color) => {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const context = canvas.getContext('2d');
    context.fillStyle = `rgb(${color})`;
    context.fillRect(0, 0, 256, 256);
    return canvas.toDataURL('image/png').split(',')[1];
  }, TILE_COLOR);

const pixelsOf = (page, png, points) =>
  page.evaluate(
    async ({ base64, at }) => {
      const image = new Image();
      image.src = `data:image/png;base64,${base64}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d');
      context.drawImage(image, 0, 0);
      const { width, height } = image;
      const corner = context.getImageData(width - 160, height - 40, 160, 40).data;
      let white = 0;
      let dark = 0;
      for (let index = 0; index < corner.length; index += 4) {
        const level = (corner[index] + corner[index + 1] + corner[index + 2]) / 3;
        if (level > 200) white += 1;
        if (level < 110) dark += 1;
      }
      return {
        size: { width, height },
        colors: at.map(({ x, y }) => [...context.getImageData(x, y, 1, 1).data].slice(0, 3)),
        credit: { white: white / (160 * 40), dark: dark / (160 * 40) },
      };
    },
    { base64: png.toString('base64'), at: points },
  );

test('Export PNG on the 2D tab has the tiles, the layers and the credit', async ({ page }, testInfo) => {
  await openApp(page);
  const tile = Buffer.from(await solidTile(page), 'base64');
  await page.route('https://tile.openstreetmap.org/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: tile }),
  );
  await page.getByRole('tab', { name: '2D Map' }).click();
  await page.waitForFunction(() => window.__viewtopiaLeaflet);
  await page.evaluate(
    async ({ view, color }) => {
      const { useAgentLayerStore } = await import('/src/store/agentLayers.ts');
      const { useAnnotationStore } = await import('/src/store/annotations.ts');
      const half = 0.004;
      const { longitude: x, latitude: y } = view;
      const ring = [[x - half, y - half], [x + half, y - half], [x + half, y + half], [x - half, y + half], [x - half, y - half]];
      useAgentLayerStore.getState().addLayer({
        id: 'parcel',
        name: 'Parcel',
        color: `#${color.map((part) => part.toString(16).padStart(2, '0')).join('')}`,
        style: { opacity: 1 },
        attribution: 'City of Toronto',
        geojson: {
          type: 'FeatureCollection',
          features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }],
        },
      });
      const { layers, addRasterLayer } = useAgentLayerStore.getState();
      const { moveLayer } = await import('/src/store/layerOrder.ts');
      const picture = new OffscreenCanvas(1, 1);
      picture.getContext('2d').fillRect(0, 0, 1, 1);
      const reader = new FileReader();
      reader.readAsDataURL(await picture.convertToBlob());
      await new Promise((resolve) => reader.addEventListener('load', resolve));
      addRasterLayer({ id: 'plan', name: 'Plan', url: reader.result, corners: ring.slice(0, 4).reverse(), opacity: 1, visible: true });
      useAgentLayerStore.getState().addLayer({ ...layers[0], id: 'under', name: 'Under', color: '#000000' });
      moveLayer('under', 0);
      useAgentLayerStore.getState().addLayer({
        id: 'sites',
        name: 'Sites',
        style: { markerNumberField: 'rank', markerTitleField: 'title' },
        geojson: {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              properties: { rank: 1, title: 'First site', 'marker-color': '#ff00ff' },
              geometry: { type: 'Point', coordinates: [x, y + 0.003] },
            },
          ],
        },
      });
      useAgentLayerStore.setState({ markers: [{ lat: y, lon: x - 0.012, color: '#ffff00', label: 'Marker label' }] });
      useAnnotationStore.setState({
        annotations: [{ id: 'pin', label: 'Site', color: '#00ff00', lng: x + 0.012, lat: y }],
      });
      window.__viewtopiaLeaflet.setView([y, x], view.zoom, { animate: false });
      // a drag leaves every leaflet pane with an offset
      window.__viewtopiaLeaflet.panBy([60, 30], { animate: false });
    },
    { view: VIEW, color: PARCEL_COLOR },
  );
  await expect
    .poll(() =>
      page.evaluate(() => {
        const tiles = [...document.querySelectorAll('#leaflet-container img.leaflet-tile')];
        return tiles.length > 0 && tiles.every((img) => img.classList.contains('leaflet-tile-loaded'));
      }),
    )
    .toBe(true);

  const positions = await page.evaluate(({ longitude, latitude }) => {
    const map = window.__viewtopiaLeaflet;
    const at = (lng) => {
      const { x, y } = map.latLngToContainerPoint([latitude, lng]);
      return { x: Math.round(x * 2), y: Math.round(y * 2) };
    };
    const { x: width, y: height } = map.getSize();
    return { parcel: at(longitude), pin: at(longitude + 0.012), marker: at(longitude - 0.012), tiles: { x: 200, y: height }, size: { width: width * 2, height: height * 2 } };
  }, VIEW);

  const downloading = page.waitForEvent('download');
  await openTool(page, 'Actions', 'Export PNG');
  const exported = testInfo.outputPath('export.png');
  await (await downloading).saveAs(exported);
  await testInfo.attach('export', { path: exported, contentType: 'image/png' });
  const png = await readFile(exported);

  const { size, colors, credit } = await pixelsOf(page, png, [positions.tiles, positions.parcel, positions.pin, positions.marker]);
  expect(size).toEqual(positions.size);
  expect(colors).toEqual([TILE_COLOR, PARCEL_COLOR, [0, 255, 0], [255, 255, 0]]);
  expect(credit.white).toBeGreaterThan(0.5);
  expect(credit.dark).toBeGreaterThan(0.02);
});

for (const renderer of ['maplibre', 'cesium']) {
  test(`Export PNG on the 3D tab has the map and the basemap credit in ${renderer}`, async ({ page }, testInfo) => {
    await openApp(page);
    const tile = Buffer.from(await solidTile(page), 'base64');
    await page.route('https://tile.openstreetmap.org/**', (route) =>
      route.fulfill({ status: 200, contentType: 'image/png', body: tile }),
    );
    await page.evaluate(async (renderer) => {
      const { useAppStore } = await import('/src/store/app.ts');
      useAppStore.setState({ renderer, basemap: 'osm', activeTab: 'globe' });
    }, renderer);
    await page.waitForFunction(
      (renderer) => (renderer === 'maplibre' ? window.__viewtopiaMap : window.__viewtopiaViewer),
      renderer,
    );
    await page.evaluate(({ renderer, longitude, latitude }) => {
      if (renderer === 'maplibre') {
        window.__viewtopiaMap.jumpTo({ center: [longitude, latitude], zoom: 14, pitch: 0 });
        return;
      }
      const { camera, scene } = window.__viewtopiaViewer;
      const radians = (degrees) => (degrees * Math.PI) / 180;
      camera.setView({
        destination: scene.globe.ellipsoid.cartographicToCartesian({
          longitude: radians(longitude),
          latitude: radians(latitude),
          height: 3000,
        }),
      });
    }, { renderer, ...VIEW });
    await page.waitForFunction(
      (renderer) =>
        renderer === 'maplibre'
          ? window.__viewtopiaMap.loaded() && window.__viewtopiaMap.areTilesLoaded()
          : window.__viewtopiaViewer.scene.globe.tilesLoaded,
      renderer,
    );
    await page.waitForTimeout(500);

    const downloading = page.waitForEvent('download');
    await openTool(page, 'Actions', 'Export PNG');
    const exported = testInfo.outputPath('export.png');
    await (await downloading).saveAs(exported);
    await testInfo.attach('export', { path: exported, contentType: 'image/png' });

    const { colors, credit } = await pixelsOf(page, await readFile(exported), [{ x: 700, y: 500 }]);
    colors[0].forEach((part, index) => expect(Math.abs(part - TILE_COLOR[index])).toBeLessThan(12));
    // cesium draws one pixel per css pixel, so its credit fills a quarter of the corner
    expect(credit.white).toBeGreaterThan(0.2);
    expect(credit.dark).toBeGreaterThan(0.005);
  });
}

test('the Cesium scale is the ground between two points on a two pixel ratio screen', async ({ page }) => {
  await openApp(page);
  const { shown, measured } = await page.evaluate(async ({ longitude, latitude }) => {
    const { cesiumMetersPerCssPixel } = await import('/src/hooks/cameraSync.ts');
    const viewer = window.__viewtopiaViewer;
    const { camera, scene, canvas } = viewer;
    const { ellipsoid } = scene.globe;
    const radians = (degrees) => (degrees * Math.PI) / 180;
    camera.setView({
      destination: ellipsoid.cartographicToCartesian({
        longitude: radians(longitude),
        latitude: radians(latitude),
        height: 3000,
      }),
    });
    viewer.render();
    const middle = { x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 };
    const left = camera.pickEllipsoid({ x: middle.x - 100, y: middle.y }, ellipsoid);
    const right = camera.pickEllipsoid({ x: middle.x + 100, y: middle.y }, ellipsoid);
    return {
      shown: cesiumMetersPerCssPixel(scene) * 200,
      measured: Math.hypot(left.x - right.x, left.y - right.y, left.z - right.z),
    };
  }, VIEW);
  expect(Math.abs(shown / measured - 1)).toBeLessThan(0.01);
});
