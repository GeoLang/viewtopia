import { test, expect } from '../console-guard';
import { PANEL, openApp, openTool } from '../panel-helpers';
import { mintToken } from '../../../scripts/platform-token.mjs';
import { serveHeights } from '../terrain-heights.js';

/**
 * Functional smoke for the Analysis menu panels against the live platform stack.
 * Each test opens the panel through its menu path, drives the primary control and
 * asserts the effect it produces: a Cesium data source / imagery layer, a deck.gl
 * layer, or a scene property.
 *
 * tiletopia's elevation profile needs a platform session, so the token is seeded
 * into the auth store's localStorage key before boot (see lib/apiAuth.ts).
 *
 * Run: npx playwright test -c playwright.panels.config.js tests/e2e/panels/analysis.spec.js
 */

const TOKEN = mintToken({ role: 'editor', sub: 'panels-analysis-e2e' });

/** Source/layer id prefix of a native maplibre heatmap (src/lib/mapHeatmap.ts). */
const HEATMAP_PREFIX = 'native-heatmap-';

const POINTS = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', geometry: { type: 'Point', coordinates: [-0.1, 51.5] }, properties: { weight: 5 } },
    { type: 'Feature', geometry: { type: 'Point', coordinates: [-0.12, 51.51] }, properties: { weight: 2 } },
    { type: 'Feature', geometry: { type: 'Point', coordinates: [-0.09, 51.49] }, properties: { weight: 9 } },
  ],
};

/** 256px gray tile, so the basemap never depends on the public CDN. */
const TILE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAQAAAAEACAIAAADTED8xAAAB+0lEQVR42u3TMQ0AAAzDsPLHU4C9h2E2hEhJ4bFIgAHAAGAAMAAYAAwABgADgAHAAGAAMAAYAAwABgADgAHAAGAAMAAYAAwABgADgAHAAGAAMAAYAAwABgADgAHAAGAAMAAYAAwABgADgAHAAGAAMAAYAAwABgADgAHAAGAADAAGAAOAAcAAYAAwABgADAAGAAOAAcAAYAAwABgADAAGAAOAAcAAYAAwABgADAAGAAOAAcAAYAAwABgADAAGAAOAAcAAYAAwABgADAAGAAOAAcAAYAAwABgADAAGAAOAATAAGAAMAAYAA4ABwABgADAAGAAMAAYAA4ABwABgADAAGAAMAAYAA4ABwABgADAAGAAMAAYAA4ABwABgADAAGAAMAAYAA4ABwABgADAAGAAMAAYAA4ABwABgADAAGAAMgAHAAGAAMAAYAAwABgADgAHAAGAAMAAYAAwABgADgAHAAGAAMAAYAAwABgADgAHAAGAAMAAYAAwABgADgAHAAGAAMAAYAAwABgADgAHAAGAAMAAYAAwABgADgAHAAGAAMAAGAAOAAcAAYAAwABgADAAGAAOAAcAAYAAwABgADAAGAAOAAcAAYAAwABgADAAGAAOAAcAAYAAwABgADAAGAAOAAcAAYAAwABgADAAGAAOAAcAAYAAwABgADADXAJwlH6V1Y2tLAAAAAElFTkSuQmCC',
  'base64',
);

async function openViewer(page) {
  // the basemap CDN is outside this stack: one DNS hiccup on a tile is a console
  // error the guard fails the test on, so the tiles are served from here
  await page.route('https://basemaps.cartocdn.com/**', (route) =>
    route.fulfill({ contentType: 'image/png', body: TILE }),
  );
  await page.addInitScript((token) => {
    if (token) {
      localStorage.setItem(
        'viewtopia_auth',
        JSON.stringify({ user: { email: 'panels-e2e@example.com' }, token }),
      );
    }
  }, TOKEN);
  await openApp(page);
}

async function openPanel(page, label) {
  await openTool(page, 'Analysis', label);
  const panel = page.locator(PANEL);
  await expect(panel).toHaveCount(1);
  return panel;
}

async function closePanel(page, panel) {
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
}

/** Names of the data sources on the live Cesium viewer. */
const dataSourceNames = (page) =>
  page.evaluate(() => {
    const v = window.__viewtopiaViewer;
    if (!v || v.isDestroyed()) return null;
    return Array.from({ length: v.dataSources.length }, (_, i) => v.dataSources.get(i).name ?? '');
  });

/** ids of the layers the live MapLibre map draws for a result source. */
const mapLayerIds = (page, prefix) =>
  page.evaluate((p) => {
    const m = window.__viewtopiaMap;
    if (!m) return null;
    return (m.getStyle()?.layers ?? []).map((l) => l.id).filter((id) => id.startsWith(p));
  }, prefix);

/** Move a Mantine slider by keyboard, one step per press. */
async function nudgeSlider(page, slider, key, steps) {
  await slider.focus();
  for (let i = 0; i < steps; i++) await page.keyboard.press(key);
}

test.describe('Analysis panels', () => {
  test.describe.configure({ mode: 'parallel' });

  test('clipping: the axis and position controls drive the scene clipping planes', async ({
    page,
  }) => {
    await openViewer(page);
    const panel = await openPanel(page, 'Clip');

    // full state of the globe's clipping planes, or null when the globe is unclipped
    const clipState = () =>
      page.evaluate(() => {
        const planes = window.__viewtopiaViewer.scene.globe.clippingPlanes;
        if (!planes) return null;
        return {
          enabled: planes.enabled,
          count: planes.length,
          planes: Array.from({ length: planes.length }, (_, i) => {
            const p = planes.get(i);
            return { normal: [p.normal.x, p.normal.y, p.normal.z], distance: p.distance };
          }),
        };
      });
    const clipping = async () => {
      const s = await clipState();
      return !!s && s.enabled && s.count > 0;
    };

    expect(await clipping()).toBe(false);

    await panel.getByRole('button', { name: 'Enable Clip' }).click();
    await expect(panel.getByRole('button', { name: 'Disable Clip' })).toBeVisible();

    const enabled = await clipState();
    expect(await clipping()).toBe(true);
    const [plane] = enabled.planes;
    expect(Math.hypot(...plane.normal)).toBeCloseTo(1, 5);
    expect(Number.isFinite(plane.distance)).toBe(true);

    // position starts at 50%; ten steps moves the cut, so the plane distance shifts
    await nudgeSlider(page, panel.locator('[role="slider"]').first(), 'ArrowRight', 10);
    await expect(panel).toContainText('Position: 60%');
    const moved = await clipState();
    expect(moved.count).toBe(enabled.count);
    expect(moved.planes[0].distance).not.toBeCloseTo(plane.distance, 3);

    // a different axis cuts along a different normal, at the same plane count
    await panel.getByText('X', { exact: true }).click();
    await expect(panel.getByRole('radio', { name: 'X' })).toBeChecked();
    const other = await clipState();
    expect(other.count).toBe(moved.count);
    expect(other.planes[0].normal).not.toEqual(moved.planes[0].normal);

    await panel.getByRole('button', { name: 'Disable Clip' }).click();
    await expect(panel.getByRole('button', { name: 'Enable Clip' })).toBeVisible();
    expect(await clipping()).toBe(false);

    await closePanel(page, panel);
    expect(await clipping()).toBe(false);
  });

  test('crossSection: Generate Profile samples the line into a chart and draws it', async ({
    page,
  }) => {
    // a ramp of 100 m between the ends of the panel's line, instead of the real terrain
    await serveHeights(page, (longitude) => ((longitude + 0.1) / 0.05) * 100 + 0.2);

    await openViewer(page);
    const panel = await openPanel(page, 'Section');
    expect(await dataSourceNames(page)).toEqual([]);

    await panel.getByLabel('Sample Points').fill('10');
    await panel.getByRole('button', { name: 'Generate Profile' }).click();

    // 11 samples off the ramp above: 0 m to 100 m, climbing all the way.
    await expect(page.getByTestId('crosssection-stats')).toContainText('Min Elev: 0 m');
    await expect(page.getByTestId('crosssection-stats')).toContainText('Max Elev: 100 m');
    await expect(page.getByTestId('crosssection-stats')).toContainText('Gain:     +100 m');
    await expect(page.locator('svg[aria-label="elevation profile"]')).toBeVisible();

    // the sampled path is drawn onto the scene as one polyline entity
    await expect.poll(() => dataSourceNames(page), { timeout: 30000 }).toHaveLength(1);
    expect(
      await page.evaluate(() => window.__viewtopiaViewer.dataSources.get(0).entities.values.length),
    ).toBe(1);

    await closePanel(page, panel);
  });

  test('heatmap: Add renders a native maplibre heatmap layer at the chosen radius', async ({
    page,
  }) => {
    await openViewer(page);
    const panel = await openPanel(page, 'Heatmap');

    await panel.getByRole('textbox', { name: 'GeoJSON' }).fill(JSON.stringify(POINTS));
    // radius starts at 30px; five steps up must reach the layer as heatmap-radius 35
    await nudgeSlider(page, panel.locator('[role="slider"]').first(), 'ArrowRight', 5);
    await expect(panel).toContainText('Radius: 35px');

    await panel.getByRole('button', { name: 'Add', exact: true }).click();

    await expect(page.getByTestId('heatmap-status')).toHaveText('Heatmap added: 3 points');
    await expect(page.locator('#maplibre-container canvas').first()).toBeVisible({ timeout: 30000 });
    // deck's HeatmapLayer draws nothing under the globe projection, so the panel
    // goes through maplibre's own heatmap layer type
    await expect
      .poll(() => mapLayerIds(page, HEATMAP_PREFIX), { timeout: 30000 })
      .toEqual([`${HEATMAP_PREFIX}panel-heatmap`]);
    expect(
      await page.evaluate(
        (id) => window.__viewtopiaMap.getPaintProperty(id, 'heatmap-radius'),
        `${HEATMAP_PREFIX}panel-heatmap`,
      ),
    ).toBe(35);
    expect(
      await page.evaluate(
        async (id) => (await window.__viewtopiaMap.getSource(id).getData()).features.length,
        `${HEATMAP_PREFIX}panel-heatmap`,
      ),
    ).toBe(3);

    await page.locator(PANEL).first().getByRole('button', { name: 'Remove' }).click();
    await expect(page.getByTestId('heatmap-status')).toHaveText('Heatmap removed');
    await expect.poll(() => mapLayerIds(page, HEATMAP_PREFIX)).toEqual([]);

    await closePanel(page, page.locator(PANEL));
  });

  test('shadows: enabling and moving the clock drive the live Cesium scene', async ({ page }) => {
    await openViewer(page);
    const panel = await openPanel(page, 'Shadows');

    const scene = () =>
      page.evaluate(() => {
        const v = window.__viewtopiaViewer;
        return {
          shadows: v.shadows,
          lighting: v.scene.globe.enableLighting,
          clock: v.clock.currentTime.toString(),
        };
      });

    const before = await scene();
    expect(before.shadows).toBe(false);
    await expect(page.getByTestId('shadows-status')).toHaveText('shadows off @ 12:00');

    await panel.getByRole('switch', { name: 'Enable Shadows' }).click();
    await expect(page.getByTestId('shadows-status')).toHaveText('shadows on @ 12:00');
    const enabled = await scene();
    expect(enabled.shadows).toBe(true);
    expect(enabled.lighting).toBe(true);

    // time of day is the first slider; step 0.25h, so eight presses is +2h
    await nudgeSlider(page, panel.locator('[role="slider"]').first(), 'ArrowRight', 8);
    await expect(page.getByTestId('shadows-status')).toHaveText('shadows on @ 14:00');
    const moved = await scene();
    expect(moved.clock).not.toBe(enabled.clock);
    expect(moved.shadows).toBe(true);

    await closePanel(page, panel);
  });
});
