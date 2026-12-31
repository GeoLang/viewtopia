import { mkdir, writeFile } from 'node:fs/promises';
import { test, expect } from './console-guard';
import { openTool } from './panel-helpers';
import { serveEmptyServices } from './terrain-heights';

const layer = (id, geometry, symbol) => `<maplayer type="vector" geometry="${geometry}"><id>${id}</id><layername>${id}</layername>
<datasource>./data/${id}.geojson</datasource><provider>ogr</provider>${symbol}<layerOpacity>0.8</layerOpacity></maplayer>`;

const symbol = (name, type, layerClass, key, color) =>
  `<symbol name="${name}" type="${type}"><layer class="${layerClass}"><Option type="Map"><Option name="${key}" value="${color}"/></Option></layer></symbol>`;

const PROJECT = `<qgis version="3.40.1"><title>Harbour plan</title>
<layer-tree-group><layer-tree-layer id="buoys" name="Buoys" checked="Qt::Checked"/>
<layer-tree-layer id="zones" name="Zones" checked="Qt::Checked"/></layer-tree-group>
<mapcanvas><extent><xmin>7.40</xmin><ymin>43.72</ymin><xmax>7.45</xmax><ymax>43.75</ymax></extent>
<destinationsrs><spatialrefsys><authid>EPSG:4326</authid></spatialrefsys></destinationsrs></mapcanvas>
<projectlayers>${layer(
  'buoys',
  'Point',
  `<renderer-v2 type="categorizedSymbol" attr="side"><categories><category value="port" symbol="0"/><category value="starboard" symbol="1"/></categories>
  <symbols>${symbol('0', 'marker', 'SimpleMarker', 'color', '255,0,0,255')}${symbol('1', 'marker', 'SimpleMarker', 'color', '0,160,0,255')}</symbols></renderer-v2>`,
)}${layer(
  'zones',
  'Polygon',
  `<renderer-v2 type="singleSymbol"><symbols>${symbol('0', 'fill', 'SimpleFill', 'color', '0,0,255,255')}</symbols></renderer-v2>`,
)}</projectlayers></qgis>`;

const collection = (...features) =>
  JSON.stringify({ type: 'FeatureCollection', features: features.map(([geometry, properties]) => ({ type: 'Feature', geometry, properties })) });
const BUOYS = collection(
  [{ type: 'Point', coordinates: [7.42, 43.73] }, { side: 'port' }],
  [{ type: 'Point', coordinates: [7.43, 43.73] }, { side: 'starboard' }],
);
const ZONES = collection([{ type: 'Polygon', coordinates: [[[7.41, 43.725], [7.44, 43.725], [7.44, 43.74], [7.41, 43.725]]] }, {}]);

const file = (name, text) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(text) });

test('a QGIS project opens with its layers, and takes a missing file later', async ({ page }) => {
  await serveEmptyServices(page);
  await page.goto('/');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });

  const drop = await page.evaluateHandle(
    ([project, buoys]) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([project], 'harbour.qgs'));
      transfer.items.add(new File([buoys], 'buoys.geojson'));
      return transfer;
    },
    [PROJECT, BUOYS],
  );
  for (const type of ['dragenter', 'drop']) await page.dispatchEvent('body', type, { dataTransfer: drop });

  const report = page.getByRole('dialog', { name: 'Harbour plan' });
  await expect(report.getByText('1 of 2 layers are on the map')).toBeVisible({ timeout: 30000 });
  await expect(report.getByText('Needs the file zones.geojson')).toBeVisible();

  const chooser = page.waitForEvent('filechooser');
  await report.getByRole('button', { name: 'Add files' }).click();
  await (await chooser).setFiles(file('zones.geojson', ZONES));
  await expect(report.getByText('2 of 2 layers are on the map')).toBeVisible();
  await report.getByRole('button', { name: 'Done' }).click();

  await expect
    .poll(() => page.evaluate(() => window.__viewtopiaMap.getCenter().toArray().map((degrees) => Number(degrees.toFixed(1)))))
    .toEqual([7.4, 43.7]);
  const card = page.locator('[data-map-card]');
  await expect(card.getByText('Buoys')).toBeVisible();
  await expect(card.getByText('Zones')).toBeVisible();
});

test('a dropped project folder opens with the data in its subfolders', async ({ page }, testInfo) => {
  const folder = testInfo.outputPath('harbour');
  await mkdir(`${folder}/data`, { recursive: true });
  await writeFile(`${folder}/harbour.qgs`, PROJECT);
  await writeFile(`${folder}/notes.docx`, 'not a map');
  await writeFile(`${folder}/data/buoys.geojson`, BUOYS);
  await writeFile(`${folder}/data/zones.geojson`, ZONES);
  await serveEmptyServices(page);
  await page.goto('/');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });

  const browser = await page.context().newCDPSession(page);
  const data = { items: [], files: [folder], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop']) await browser.send('Input.dispatchDragEvent', { type, x: 640, y: 400, data });

  const report = page.getByRole('dialog', { name: 'Harbour plan' });
  await expect(report.getByText('2 of 2 layers are on the map')).toBeVisible({ timeout: 30000 });
});

test('a pasted ArcGIS Online link opens the web map', async ({ page }) => {
  const id = '0123456789abcdef0123456789abcdef';
  const service = 'https://services.example.com/arcgis/rest/services/Trees/FeatureServer/0';
  const renderer = { type: 'simple', symbol: { type: 'esriSMS', color: [0, 128, 0, 255] } };
  const webMap = { operationalLayers: [{ id: 'trees', title: 'Trees', layerType: 'ArcGISFeatureLayer', url: service }] };
  const item = `https://town.maps.arcgis.com/sharing/rest/content/items/${id}`;
  await serveEmptyServices(page);
  await page.route(`${item}?f=json`, (route) => route.fulfill({ json: { type: 'Web Map', title: 'Street trees' } }));
  await page.route(`${item}/data?f=json`, (route) => route.fulfill({ json: webMap }));
  await page.route(`${service}?f=json`, (route) => route.fulfill({ json: { maxRecordCount: 100, drawingInfo: { renderer } } }));
  await page.route(`${service}/query?*`, (route) =>
    route.fulfill({ json: route.request().url().includes('returnCountOnly') ? { count: 2 } : JSON.parse(BUOYS) }),
  );
  await page.goto('/');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
  await openTool(page, 'Data', 'Data Sources');
  await page.getByRole('tab', { name: 'ArcGIS' }).click();
  await page.getByLabel('Open a link').fill(`https://town.maps.arcgis.com/apps/mapviewer/index.html?webmap=${id}`);
  await page.getByRole('button', { name: 'Open', exact: true }).click();

  const report = page.getByRole('dialog', { name: 'Street trees' });
  await expect(report.getByText('1 of 1 layers are on the map')).toBeVisible({ timeout: 30000 });
});

test('a search of ArcGIS Online adds a layer', async ({ page }) => {
  const id = 'fedcba9876543210fedcba9876543210';
  const service = 'https://services.example.com/arcgis/rest/services/Buoys/FeatureServer';
  const item = { id, title: 'Harbour buoys', owner: 'harbourmaster', type: 'Feature Service', url: service, extent: [[7.4, 43.72], [7.45, 43.75]] };
  await serveEmptyServices(page);
  await page.route('https://www.arcgis.com/sharing/rest/search?*', (route) => {
    const words = new URL(route.request().url()).searchParams.get('q');
    const results = words.includes('buoys') && words.includes('access:public') ? [item] : [];
    return route.fulfill({ json: { total: results.length, nextStart: -1, results } });
  });
  await page.route(`https://www.arcgis.com/sharing/rest/content/items/${id}?f=json`, (route) => route.fulfill({ json: item }));
  await page.route(`${service}?f=json`, (route) => route.fulfill({ json: { layers: [{ id: 3, name: 'Buoys' }] } }));
  await page.route(`${service}/3?f=json`, (route) => route.fulfill({ json: { maxRecordCount: 100, copyrightText: 'Harbour office' } }));
  await page.route(`${service}/3/query?*`, (route) =>
    route.fulfill({ json: route.request().url().includes('returnCountOnly') ? { count: 2 } : JSON.parse(BUOYS) }),
  );
  await page.goto('/');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
  await openTool(page, 'Data', 'Data Sources');
  await page.getByRole('tab', { name: 'ArcGIS' }).click();
  await page.getByLabel('Search public maps, scenes and layers').fill('buoys');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByTestId('arcgis-item')).toContainText('harbourmaster');
  await page.getByRole('button', { name: 'Add Harbour buoys' }).click();

  const report = page.getByRole('dialog', { name: 'Harbour buoys' });
  await expect(report.getByText('1 of 1 layers are on the map')).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId('dataset-attributions')).toContainText('Harbour office');
});

test('a search of open data portals adds a dataset of a city', async ({ page }) => {
  const town = 'https://data.town.example';
  const result = {
    resource: { id: 'abcd-1234', type: 'dataset', name: 'Buoys of the town', attribution: 'Harbour office', columns_datatype: ['Point'] },
    metadata: { domain: 'data.town.example' },
  };
  await serveEmptyServices(page);
  await page.route('https://api.us.socrata.com/api/catalog/v1?*', (route) => route.fulfill({ json: { resultSetSize: 1, results: [result] } }));
  await page.route(`${town}/api/views/abcd-1234.json`, (route) =>
    route.fulfill({ json: { name: 'Buoys of the town', attribution: 'Harbour office', columns: [{ fieldName: 'spot', dataTypeName: 'point' }] } }),
  );
  await page.route(`${town}/resource/abcd-1234.json?*`, (route) => route.fulfill({ json: [{ total: '2' }] }));
  await page.route(`${town}/resource/abcd-1234.geojson?*`, (route) => route.fulfill({ json: JSON.parse(BUOYS) }));
  await page.goto('/');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
  await openTool(page, 'Data', 'Data Sources');
  await page.getByRole('tab', { name: 'Open data' }).click();
  await page.getByRole('combobox', { name: 'Portal' }).click();
  await page.getByRole('option', { name: 'Cities and states, US and Canada' }).click();
  await page.getByLabel('Search the open data of governments').fill('buoys');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('button', { name: 'Add Buoys of the town' }).click();

  await expect(page.getByTestId('open-data-status')).toContainText('2 features', { timeout: 30000 });
  await expect(page.getByTestId('dataset-attributions')).toContainText('Harbour office');
});

const sizedSymbol = (name, type, layerClass, options) =>
  `<symbol name="${name}" type="${type}"><layer class="${layerClass}"><Option type="Map">${Object.entries(options)
    .map(([key, value]) => `<Option name="${key}" value="${value}"/>`)
    .join('')}</Option></layer></symbol>`;
const RED = '255,0,0,255';
const SIZED_PROJECT = `<qgis version="3.40.1"><title>Harbour depths</title>
<layer-tree-group><layer-tree-layer id="buoys" name="Buoys" checked="Qt::Checked"/>
<layer-tree-layer id="zones" name="Zones" checked="Qt::Checked"/></layer-tree-group>
<mapcanvas><extent><xmin>7.40</xmin><ymin>43.72</ymin><xmax>7.45</xmax><ymax>43.75</ymax></extent>
<destinationsrs><spatialrefsys><authid>EPSG:4326</authid></spatialrefsys></destinationsrs></mapcanvas>
<projectlayers>${layer(
  'buoys',
  'Point',
  `<renderer-v2 type="graduatedSymbol" attr="depth" graduatedMethod="GraduatedSize">
  <ranges><range lower="0" upper="10" symbol="0"/><range lower="10" upper="90" symbol="1"/></ranges>
  <symbols>${sizedSymbol('0', 'marker', 'SimpleMarker', { color: RED, size: 6, size_unit: 'Point' })}${sizedSymbol('1', 'marker', 'SimpleMarker', { color: RED, size: 30, size_unit: 'Point' })}</symbols>
  <classificationMethod id="EqualInterval"/></renderer-v2>`,
)}${layer(
  'zones',
  'Polygon',
  `<renderer-v2 type="singleSymbol"><symbols>${sizedSymbol('0', 'fill', 'SimpleFill', { color: '0,0,255,255', outline_style: 'solid', outline_width: 4.5, outline_width_unit: 'Point' })}</symbols></renderer-v2>`,
)}</projectlayers></qgis>`;
const DEPTHS = collection(
  [{ type: 'Point', coordinates: [7.42, 43.73] }, { depth: 5 }],
  [{ type: 'Point', coordinates: [7.43, 43.735] }, { depth: 40 }],
);

test('symbol sizes of a project are the same in every renderer, and the editor changes them', async ({ page }, testInfo) => {
  await serveEmptyServices(page);
  await page.goto('/');
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
  const drop = await page.evaluateHandle(
    (files) => {
      const transfer = new DataTransfer();
      for (const [name, text] of files) transfer.items.add(new File([text], name));
      return transfer;
    },
    [['depths.qgs', SIZED_PROJECT], ['buoys.geojson', DEPTHS], ['zones.geojson', ZONES]],
  );
  for (const type of ['dragenter', 'drop']) await page.dispatchEvent('body', type, { dataTransfer: drop });
  const report = page.getByRole('dialog', { name: 'Harbour depths' });
  await expect(report.getByText('2 of 2 layers are on the map')).toBeVisible({ timeout: 30000 });
  await report.getByRole('button', { name: 'Done' }).click();

  const drawnRadii = () =>
    page.evaluate(() => {
      const map = window.__viewtopiaMap;
      const circles = map.queryRenderedFeatures().filter(({ layer }) => layer.type === 'circle');
      return [...new Set(circles.map(({ layer }) => layer.paint['circle-radius']))].sort((one, other) => one - other);
    });
  await expect.poll(drawnRadii).toEqual([4, 20]);
  const outline = () =>
    page.evaluate(() => {
      const lines = window.__viewtopiaMap.queryRenderedFeatures().filter(({ layer }) => layer.id.startsWith('agent-layer-') && layer.type === 'line');
      return lines[0]?.layer.paint['line-width'];
    });
  await expect.poll(outline).toBe(6);
  await page.screenshot({ path: testInfo.outputPath('maplibre.png') });

  const card = page.locator('[data-map-card]');
  await card.getByRole('tab', { name: /^Legend/ }).click();
  const swatchesOf = (name) => card.getByTestId('legend-layer').filter({ hasText: name }).getByTestId('legend-swatch');
  await expect(swatchesOf('Buoys').first()).toHaveCSS('width', '8px');
  await expect(swatchesOf('Buoys').nth(1)).toHaveCSS('width', '40px');
  await expect(swatchesOf('Zones')).toHaveCSS('border-top-width', '6px');
  await page.screenshot({ path: testInfo.outputPath('legend.png') });

  await card.getByRole('tab', { name: /^Layers/ }).click();
  await card.getByText('Buoys', { exact: true }).click();
  await page.getByLabel('Point radius of 10+').fill('12');
  await expect.poll(drawnRadii).toEqual([4, 12]);
  await page.screenshot({ path: testInfo.outputPath('editor.png') });

  await page.getByRole('button', { name: 'Basemap & renderer' }).click();
  await page.locator('input[value="MapLibre"]').first().click();
  await page.getByRole('option', { name: 'CesiumJS', exact: true }).click();
  await page.waitForFunction(() => !!window.__viewtopiaViewer, null, { timeout: 60000 });
  const onGlobe = () =>
    page.evaluate(() => {
      const { dataSources } = window.__viewtopiaViewer;
      const entities = Array.from({ length: dataSources.length }, (_, index) => dataSources.get(index).entities.values).flat();
      return {
        points: entities.flatMap(({ point }) => (point ? [point.pixelSize.getValue()] : [])).sort((one, other) => one - other),
        pins: entities.filter(({ billboard }) => billboard).length,
        outlines: entities.flatMap(({ polyline }) => (polyline ? [polyline.width.getValue()] : [])),
      };
    });
  await expect.poll(onGlobe, { timeout: 30000 }).toEqual({ points: [8, 24], pins: 0, outlines: [6] });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: testInfo.outputPath('cesium.png') });

  await page.getByRole('tab', { name: '2D Map' }).click();
  await page.waitForFunction(() => window.__viewtopiaLeaflet);
  const onLeaflet = () =>
    page.evaluate(() => {
      const drawn = { radii: [], colors: [], widths: [] };
      window.__viewtopiaLeaflet.eachLayer(({ feature, options }) => {
        if (feature?.geometry.type === 'Point') {
          drawn.radii.push(options.radius);
          drawn.colors.push(options.fillColor);
        }
        if (feature?.geometry.type === 'Polygon') drawn.widths.push(options.weight);
      });
      return { ...drawn, radii: drawn.radii.sort((one, other) => one - other) };
    });
  await expect.poll(onLeaflet).toEqual({ radii: [4, 12], colors: ['#ff0000', '#ff0000'], widths: [6] });
  await page.screenshot({ path: testInfo.outputPath('leaflet.png') });
});
