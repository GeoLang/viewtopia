import { readFile } from 'node:fs/promises';
import { test as unguardedTest } from '@playwright/test';
import { allowConsoleError, test as guardedTest, expect } from './console-guard';
import { clickElement, clickPlace, dropIfc, expectModelAt, WITH_COORDINATES, WITHOUT_COORDINATES } from './local-ifc-helpers';
import { clickRoof, dropScan, expectRoofColor, expectRoofPoint } from './local-scan-helpers';
import { PANEL, openMapCardTab, openPreference, openTool } from './panel-helpers';
import { expectDrawnFills, importSld, LAND_USE, LAND_USE_COLOURS, sldFixture } from './sld-helpers';
import { chooseSamples, SOIL } from './surface-helpers';
import { TOOL_MENU_GROUPS } from '../../src/components/toolMenus';
import { CORNER } from '../lasFile';

/** The build of `pnpm build:static` on a plain file server, under a sub-path and without any service. */

const VIEWER_PATH = '/viewtopia/app/';
const VECTOR_FIXTURES = new URL('../fixtures/vector/', import.meta.url).pathname;
const GEODATABASE = new URL('../fixtures/geodatabase/fixture.gdb.zip', import.meta.url).pathname;
const RIBBON_GROUPS = TOOL_MENU_GROUPS.filter(({ group }) => group !== 'More');
const itemsOf = ({ sections }) => sections.flat();
const HIDDEN_LABELS = TOOL_MENU_GROUPS.flatMap(itemsOf).filter(({ service }) => service).map(({ label }) => label);

const SERVER_WORDS = /sign in|HTTP \d{3}|agent|is not on this server/i;
const OUTSIDE_HOST_REFUSED = /Failed to load resource: net::ERR_NAME_NOT_RESOLVED/;
// PluginHost puts a plugin's panel into a plain box beside the map
const PLUGIN_PANEL = 'main > div > [class*="mantine-Paper-root"], .panel-dock [class*="mantine-Paper-root"]';

// @panoramax/web-viewer requests the text of its logo as an address when its own service is away
const isPanoramaxLogo = (url) => url.includes('Created%20with%20Inkscape');

const test = guardedTest.extend({
  page: async ({ page, baseURL }, use) => {
    const { origin } = new URL(baseURL);
    const strayRequests = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.origin === origin && !url.pathname.startsWith(VIEWER_PATH)) strayRequests.push(request.url());
    });
    page.on('response', (response) => {
      if (response.url().startsWith(origin) && response.status() >= 400 && !isPanoramaxLogo(response.url())) strayRequests.push(`${response.status()} ${response.url()}`);
    });
    await use(page);
    expect(strayRequests, 'requests that the file server cannot answer').toEqual([]);
  },
});

async function openViewer(page, { renderer = 'maplibre', firstVisit = false } = {}) {
  await page.addInitScript(
    ([shownRenderer, isFirstVisit]) => {
      if (isFirstVisit) return;
      localStorage.setItem('viewtopia-first-run', 'dismissed');
      if (localStorage.getItem('viewtopia-app')) return;
      localStorage.setItem('viewtopia-app', JSON.stringify({ state: { renderer: shownRenderer }, version: 0 }));
    },
    [renderer, firstVisit],
  );
  await page.goto('');
  await expect(page.getByRole('tab', { name: 'Layers' })).toBeVisible({ timeout: 60000 });
  if (renderer === 'maplibre') {
    await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
  } else {
    await page.waitForFunction(() => window.__viewtopiaViewer, null, { timeout: 60000 });
  }
}

async function browseFiles(page, files) {
  await openTool(page, 'Data', 'Data Sources');
  await page.getByRole('tab', { name: 'Files' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Browse Files' }).click();
  await (await chooser).setFiles(files);
}

const layerCard = (page) => page.locator('[data-map-card]');

test('a first visit names no account, chat or service', async ({ page }) => {
  await openViewer(page, { firstVisit: true });

  const welcome = page.getByTestId('first-run-overlay');
  await expect(welcome).toContainText('your files stay in this browser');
  await expect(welcome.getByRole('link', { name: 'your own server' })).toHaveAttribute('href', 'https://geolang.github.io/quick-start/');
  await expect(welcome).not.toContainText('account');

  const header = page.locator('header');
  for (const name of ['Log in', 'Login', 'Share', 'Live', 'Show chat', 'Sync status']) {
    await expect(header.getByRole('button', { name, exact: true })).toHaveCount(0);
  }
  await expect(header).not.toContainText(/down/i);

  await welcome.getByRole('button', { name: /demo/ }).click();
  await expect(layerCard(page).getByText('San Francisco landmarks')).toBeVisible();
  await expect(page.getByTestId('tour-card')).toBeVisible();
});

for (const renderer of ['maplibre', 'cesium']) {
  for (const menu of RIBBON_GROUPS) {
    test(`every remaining tool of ${menu.group} opens on ${renderer}`, async ({ page }) => {
      allowConsoleError(page, OUTSIDE_HOST_REFUSED);
      await openViewer(page, { renderer });
      const panel = page.locator(PANEL);
      for (const { label, panel: panelId, service } of itemsOf(menu)) {
        if (service) continue;
        await test.step(label, async () => {
          await openTool(page, menu.group, label);
          // walking has no panel, the second click ends it
          if (panelId === 'walk') return openTool(page, menu.group, label);
          await expect(panel).toBeVisible();
          await expect(page.locator('main, [class*="Modal-content"]').getByText(SERVER_WORDS)).toHaveCount(0);
          await page.keyboard.press('Escape');
          await expect(panel).toHaveCount(0);
        });
      }
    });
  }
}

test('every remaining plugin, the plugin manager and the settings open', async ({ page }) => {
  allowConsoleError(page, OUTSIDE_HOST_REFUSED);
  allowConsoleError(page, /TypeError: Failed to fetch|failed to communicate with API|pictures server is not available|Created%20with%20Inkscape/);
  await openViewer(page);
  const plugins = await page.evaluate(() => window.__viewtopiaPlugins);
  expect(plugins.length).toBeGreaterThan(8);
  for (const { name } of plugins) {
    await test.step(name, async () => {
      await openTool(page, 'Plugins', name);
      await expect(page.locator(PLUGIN_PANEL).first()).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator(PLUGIN_PANEL)).toHaveCount(0);
    });
  }

  await openPreference(page, 'Plugin Manager');
  await expect(page.getByTestId('plugin-manager-panel')).toBeVisible();
  await page.getByRole('button', { name: 'Settings' }).click();
  const settings = page.getByTestId('settings-panel');
  await expect(settings).toBeVisible();
  await expect(settings).not.toContainText(/backend|ai model/i);
});

test('the menus and the command palette leave out the tools of a service', async ({ page }) => {
  await openViewer(page);
  const header = page.locator('header');
  for (const { group } of RIBBON_GROUPS) {
    await header.getByRole('tab', { name: group, exact: true }).click();
    const more = header.getByRole('button', { name: 'More', exact: true });
    const isFolded = await more.isVisible();
    if (isFolded) await more.click();
    for (const label of HIDDEN_LABELS) {
      await expect(header.getByRole('button', { name: label, exact: true })).toHaveCount(0);
      await expect(page.getByRole('menuitem', { name: label, exact: true })).toHaveCount(0);
    }
    if (isFolded) await page.keyboard.press('Escape');
  }

  await page.keyboard.press('Control+k');
  const search = page.getByPlaceholder('Search tools, panels, plugins…');
  for (const words of ['Lidar', 'Scenario', 'Chat-only', 'Real Estate']) {
    await search.fill(words);
    await expect(page.getByText('Nothing found')).toBeVisible();
  }
  await search.fill('Share Link');
  await page.getByRole('button', { name: 'Share Link' }).click();
  await page.getByRole('button', { name: 'Generate Share Link' }).click();
  await expect(page.getByTestId('sharelink-url')).toHaveValue(/^http:\/\/localhost:\d+\/viewtopia\/app\/#/);
});

test('a route takes typed coordinates from the public router', async ({ page }) => {
  await page.route('https://router.project-osrm.org/**', (route) =>
    route.fulfill({
      json: { routes: [{ distance: 4200, duration: 600, geometry: { coordinates: [[2.35, 48.85], [2.29, 48.86]] } }] },
    }),
  );
  await openViewer(page);
  await openTool(page, 'Actions', 'Route');
  await page.getByPlaceholder(/^Origin/).fill('48.85, 2.35');
  await page.getByPlaceholder(/^Destination/).fill('48.86, 2.29');
  await page.getByRole('button', { name: 'Find Route' }).click();
  await expect(page.getByText('4.2 km')).toBeVisible();

  await page.getByPlaceholder(/^Origin/).fill('Paris');
  await page.getByRole('button', { name: 'Find Route' }).click();
  await expect(page.getByText(/This page has no place search/)).toBeVisible();
});

test('a shapefile opens, and the saved map opens again', async ({ page }, testInfo) => {
  await openViewer(page);
  await browseFiles(page, ['shp', 'shx', 'dbf', 'prj', 'cpg'].map((extension) => `${VECTOR_FIXTURES}probe.${extension}`));
  await expect(page.getByTestId('import-status')).toContainText('features', { timeout: 90000 });
  await expect(layerCard(page).getByText('probe.shp', { exact: true })).toBeVisible();
  await expect(page.getByText('Not available in chat')).toHaveCount(0);

  await openTool(page, 'Data', 'Project');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  const saved = testInfo.outputPath('saved-map.json');
  await (await download).saveAs(saved);
  expect(JSON.parse(await readFile(saved, 'utf8')).name).toBe('workspace');

  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
  await expect(layerCard(page).getByText('probe.shp', { exact: true })).toHaveCount(0);
  await openTool(page, 'Data', 'Project');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await (await chooser).setFiles(saved);
  await expect(page.getByTestId('project-status')).toHaveText('Opened workspace');
  await expect(layerCard(page).getByText('probe.shp', { exact: true })).toBeVisible();
});

test('a file geodatabase opens', async ({ page }) => {
  await openViewer(page);
  await browseFiles(page, [GEODATABASE]);
  await expect(page.getByTestId('import-status')).toHaveText('parcels: 3 features, roads: 1 features', { timeout: 30000 });
  await expect(layerCard(page).getByText('parcels', { exact: true })).toBeVisible();
});

test('an SLD file colours a layer, and a file that is no SLD is refused', async ({ page }) => {
  await openViewer(page);
  await browseFiles(page, { name: 'land-use.geojson', mimeType: 'application/geo+json', buffer: Buffer.from(JSON.stringify(LAND_USE)) });
  await expect(page.getByTestId('import-status')).toContainText('2 features', { timeout: 30000 });
  await openMapCardTab(page, 'Layers');
  await layerCard(page).getByText('land-use.geojson', { exact: true }).click();

  await importSld(page, sldFixture('categorized.sld'));
  await expect(page.getByTestId('sld-applied')).toHaveText('categorized symbology from landuse / by-type');
  await expectDrawnFills(page, LAND_USE_COLOURS);

  await importSld(page, sldFixture('not-xml.sld'));
  await expect(page.getByTestId('sld-error')).toContainText('no NamedLayer in SLD document');
});

test('a surface is made from a file of points, and the limit of the browser is named', async ({ page }) => {
  await openViewer(page);
  await browseFiles(page, { name: 'soil.geojson', mimeType: 'application/geo+json', buffer: Buffer.from(JSON.stringify(SOIL)) });
  await expect(page.getByTestId('import-status')).toContainText('61 features', { timeout: 30000 });
  const panel = await chooseSamples(page, 'soil.geojson');
  await expect(panel).toContainText('For 10 to 2,000 points.');
  await panel.getByRole('button', { name: 'Make the surface' }).click();
  await expect(panel.getByTestId('surface-quality')).toContainText('60 points', { timeout: 60000 });
  await expect(panel.getByTestId('variogram')).toBeVisible();
  await openMapCardTab(page, 'Layers');
  await expect(layerCard(page).getByText('Kriging of lead, soil.geojson', { exact: true })).toBeVisible();

  await panel.getByLabel('Cell size, m').fill('0.5');
  await panel.getByRole('button', { name: 'Make the surface' }).click();
  const failure = panel.getByTestId('raster-tools-failure');
  await expect(failure.getByRole('alert')).toHaveText(/takes too long\. The finest cell size that fits is [\d.]+ m\. That is the limit in the browser\.$/);
  await expect(failure.getByRole('button', { name: /^Use cells of/ })).toBeVisible();
});

test('an IFC without coordinates is placed on a first visit, and opens again after a reload', async ({ page }) => {
  allowConsoleError(page, OUTSIDE_HOST_REFUSED);
  await openViewer(page, { firstVisit: true });
  await expect(page.getByTestId('first-run-overlay')).toBeVisible();
  await dropIfc(page, WITHOUT_COORDINATES);
  await expect(page.getByTestId('local-ifc-place-notice')).toHaveText('The file has no coordinates.', { timeout: 60000 });
  await expect(page.getByTestId('first-run-overlay')).toHaveCount(0);
  await clickPlace(page);
  await expectModelAt(page, '11.50000, 48.10000, 1.0 m');

  await page.reload();
  await openTool(page, 'Data', 'Data Sources');
  await page.getByRole('tab', { name: 'Files' }).click();
  await page.getByTestId('ifc-saved').getByText(WITHOUT_COORDINATES).click();
  await expectModelAt(page, '11.50000, 48.10000, 1.0 m');
});

test('an IFC is edited and downloaded, and its layer has no Upload', async ({ page }) => {
  allowConsoleError(page, OUTSIDE_HOST_REFUSED);
  await openViewer(page);
  await dropIfc(page, WITH_COORDINATES);
  await expectModelAt(page, '-71.25799, 42.41491, 1.5 m');
  const panel = page.getByTestId('element-panel');
  await expect(panel.getByRole('tab')).toHaveText(['Tree', 'Find', 'Count', 'Check', 'Issues', 'Compare']);

  await clickElement(page);
  const element = page.getByTestId('local-ifc-element');
  await expect(element).toContainText('IfcWall');
  await element.getByRole('switch', { name: 'Edit properties, Enter saves' }).click({ force: true });
  await element.getByLabel('Pset_WallCommon.Reference').fill('Changed without a server');
  await element.getByLabel('Pset_WallCommon.Reference').press('Enter');
  const download = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Download the changed IFC' }).click({ timeout: 30000 });
  expect(await readFile(await (await download).path(), 'utf8')).toContain('Changed without a server');

  await openMapCardTab(page, 'Layers');
  const row = page.getByTestId('tiles3d-layer-row');
  await row.click();
  await expect(row.getByRole('button', { name: 'Remove' })).toBeVisible();
  await expect(row.getByRole('button', { name: 'Upload' })).toHaveCount(0);
});

test('a scan is drawn, read by a click and coloured, and its layer has no Upload', async ({ page }) => {
  allowConsoleError(page, OUTSIDE_HOST_REFUSED);
  await openViewer(page);
  await dropScan(page, 'roof.las', { epsgCode: CORNER.epsgCode });
  const panel = page.getByTestId('local-scan-panel');
  await expect(panel).toContainText('6,400 points', { timeout: 60000 });
  await clickRoof(page);
  await expectRoofPoint(page);
  await expectRoofColor(page, [255, 64, 32]);
  for (const [label, color] of [['Height', [217, 72, 43]], ['Class', [224, 72, 62]], ['Intensity', [255, 255, 255]]]) {
    await panel.getByText(label, { exact: true }).first().click();
    await expectRoofColor(page, color);
  }

  await openMapCardTab(page, 'Layers');
  const row = page.getByTestId('tiles3d-layer-row');
  await row.click();
  await expect(row.getByRole('button', { name: 'Remove' })).toBeVisible();
  await expect(row.getByRole('button', { name: 'Upload' })).toHaveCount(0);
});

// a service worker gets no requests while playwright answers the ones of the page
unguardedTest('the viewer starts again without a network', async ({ page, context }) => {
  await page.goto('');
  await page.evaluate(async () => {
    const { active } = await navigator.serviceWorker.ready;
    if (active.state === 'activated') return;
    await new Promise((resolve) => {
      active.addEventListener('statechange', () => active.state === 'activated' && resolve());
    });
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Layers' })).toBeVisible({ timeout: 60000 });
});
