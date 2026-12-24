import { test, expect } from './console-guard';
import { openTool, openPreference } from './panel-helpers';

/**
 * React front-end smoke test (Track 2 verification harness).
 *
 * Loads the React app (index.html) and asserts it mounts and renders its
 * core shell without runtime errors — catching white-screen crashes that build +
 * tsc miss. This is the harness new React feature ports are verified against.
 *
 * Run: npm run test:e2e:react   (serves the app on :5175 via Vite)
 *
 * NOTE: served standalone (no platform backend), so the four backend probes
 * (/api/v1/health, /tiles/v1/health, /agora/health, /agent/health) return 500
 * and /manifest.json 404 — those are expected network failures, NOT runtime
 * errors. The gate is uncaught JS exceptions (page `pageerror`), which must
 * stay empty.
 */

const REACT_URL = '/';

// vite's first compile after a start, or a box running other suites, takes
// longer than the 5 s an assertion waits by default
const BOOT_TIMEOUT = 60000;

/** Load the app and wait for its shell, however long the first boot takes. */
async function openShell(page) {
  await page.goto(REACT_URL);
  await expect(page.getByRole('tab', { name: 'Layers' })).toBeVisible({ timeout: BOOT_TIMEOUT });
}

// the first-visit welcome card is default-boot.spec.js's subject, not this one's
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('viewtopia-first-run', 'dismissed'));
});

test.describe('React shell smoke', () => {
  test('app mounts and renders the shell without runtime errors', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await openShell(page);

    // Core shell rendered: the layers card + the Cesium renderer container.
    // (Don't assert `#react-root > *` first — Mantine injects a non-visible <style>
    // as the first child, which is never "visible".)
    await expect(page.getByRole('tab', { name: 'Layers' })).toBeVisible();
    await expect(page.locator('#cesium-container')).toBeAttached();

    // No uncaught runtime errors (failed backend probes / Cesium WebGL warnings
    // are not pageerrors).
    expect(errors, `runtime errors:\n${errors.join('\n')}`).toEqual([]);
  });

  test('the ribbon folds to one header row and moves its tabs down in a narrow window', async ({ page }) => {
    const header = page.locator('header').first();
    const headerHeight = async () => (await header.boundingBox()).height;
    await page.setViewportSize({ width: 1440, height: 800 });
    await openShell(page);
    await expect.poll(headerHeight).toBeGreaterThan(48);

    await page.getByRole('button', { name: 'Fold the ribbon', exact: true }).click();
    await expect.poll(headerHeight).toBe(48);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Unfold the ribbon' })).toBeVisible({ timeout: BOOT_TIMEOUT });
    await expect.poll(headerHeight).toBe(48);

    await page.getByRole('tab', { name: 'Data', exact: true }).click();
    await page.setViewportSize({ width: 800, height: 800 });
    for (const name of ['Datasets', 'Map only', 'Preferences', 'Login']) {
      await expect(header.getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
    }
  });

  test('changing the ribbon tab leaves the map in place, and buttons that do not fit scroll sideways', async ({ page }) => {
    const header = page.locator('header').first();
    const map = page.locator('#maplibre-container canvas').first();
    const settledBoxes = async () => {
      const boxes = async () => [await header.boundingBox(), await map.boundingBox()];
      let settled;
      await expect(async () => {
        settled = await boxes();
        // mantine moves the header and the map over 200 ms
        await page.waitForTimeout(300);
        expect(await boxes()).toEqual(settled);
      }).toPass();
      return settled;
    };
    await openShell(page);
    await expect(map).toBeVisible({ timeout: BOOT_TIMEOUT });
    for (const width of [1440, 800]) {
      await page.setViewportSize({ width, height: 800 });
      const onFirstTab = await settledBoxes();
      for (const name of ['Actions', 'Analysis', 'Simulate', 'Tools', 'Data', 'Map']) {
        await header.getByRole('tab', { name, exact: true }).click();
        await expect(header.getByRole('tab', { name, exact: true })).toHaveAttribute('aria-selected', 'true');
        expect(await settledBoxes(), `the ${name} tab at ${width} px`).toEqual(onFirstTab);
      }
    }

    await header.getByRole('tab', { name: 'Data', exact: true }).click();
    const lastTool = page.getByTestId('ribbon-tools').getByRole('button').last();
    await expect(lastTool).not.toBeInViewport({ ratio: 1 });
    await page.getByTestId('ribbon-tools').hover();
    await page.mouse.wheel(3000, 0);
    await expect(lastTool).toBeInViewport({ ratio: 1 });

    await page.mouse.wheel(-3000, 0);
    await expect(lastTool).not.toBeInViewport({ ratio: 1 });
    const scrollbar = page.getByTestId('ribbon-tools').locator('.mantine-ScrollArea-scrollbar');
    await scrollbar.hover({ position: { x: 20, y: 5 } });
    await expect(scrollbar).toHaveCSS('cursor', 'grab');
    await page.mouse.down();
    await expect(scrollbar).toHaveCSS('cursor', 'grabbing');
    await page.mouse.move(800, 400);
    await expect(lastTool).toBeInViewport({ ratio: 1 });
    await page.mouse.up();
  });

  test('Map only hides the toolbars and has a button that brings them back', async ({ page }) => {
    const header = page.locator('header').first();
    const headerBottom = async () => {
      const box = await header.boundingBox();
      return box.y + box.height;
    };
    await openShell(page);
    await page.getByRole('button', { name: 'Map only' }).click();
    await expect.poll(headerBottom).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'Show the toolbars' }).click();
    await expect.poll(headerBottom).toBeGreaterThan(48);
  });

  test('a tool panel opens from the toolbar', async ({ page }) => {
    await openShell(page);
    await openTool(page, 'Map', 'Measure');
    // Opening the Measure tool renders its panel with a "Measurement" heading.
    await expect(page.getByText('Measurement').first()).toBeVisible();
  });

  test('feature picker (Inspect) opens and toggles', async ({ page }) => {
    await openShell(page);
    await openTool(page, 'Map', 'Inspect');
    // Panel renders with its "Feature Info" heading and the enable switch.
    await expect(page.getByText('Feature Info').first()).toBeVisible();
    const toggle = page.getByLabel('Click a feature to inspect');
    // Inspect is the picking mode itself, so opening it arms the picker.
    await expect(toggle).toBeChecked();
    // Mantine hides the real <input>; toggle via its visible label.
    await page.getByText('Click a feature to inspect').click();
    await expect(toggle).not.toBeChecked();
  });

  test('GeoJSON editor opens with its empty state', async ({ page }) => {
    await openShell(page);
    await openTool(page, 'Actions', 'GeoJSON Editor');
    // Panel renders its heading + the no-features empty state (nothing drawn yet).
    await expect(page.getByText('GeoJSON Editor').first()).toBeVisible();
    await expect(page.getByText(/no features yet/i)).toBeVisible();
  });

  test('style editor opens with its controls', async ({ page }) => {
    await openShell(page);
    await openTool(page, 'Actions', 'Style Editor');
    // Panel renders its heading + the color-by-property control.
    await expect(page.getByText('Style Editor').first()).toBeVisible();
    await expect(page.getByText('Color by Property')).toBeVisible();
  });

  test('theme toggle switches and persists the color scheme', async ({ page }) => {
    await openShell(page);
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-mantine-color-scheme', 'dark');
    await openPreference(page, 'Light theme');
    await expect(html).toHaveAttribute('data-mantine-color-scheme', 'light');
    // Mantine persists the choice to localStorage — survives a reload.
    await page.reload();
    await expect(html).toHaveAttribute('data-mantine-color-scheme', 'light', { timeout: BOOT_TIMEOUT });
  });

  test('one escape closes the settings panel while the mouse is on the gear', async ({ page }) => {
    // the panel asks for the model list, and this suite has no agent service
    await page.route('**/agent/models', (route) => route.fulfill({ json: { active: null, profiles: [] } }));
    await openShell(page);
    const gear = page.getByRole('button', { name: 'Settings', exact: true });
    await gear.hover();
    await expect(page.getByRole('tooltip', { name: 'Settings' })).toBeVisible();
    await gear.click();
    await expect(page.getByText('Show Minimap')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByText('Show Minimap')).toBeHidden();
  });

  test('auth modal opens and switches between login / register', async ({ page }) => {
    await page.route('**/api/v1/auth/methods', (route) =>
      route.fulfill({
        json: {
          password: true,
          signup: true,
          password_reset_email: false,
          single_sign_on: { name: 'Example', start: '/api/v1/auth/sso/start' },
        },
      }),
    );
    await openShell(page);
    // Header trigger (aria-label "Login") opens the modal while logged out.
    await page.getByRole('button', { name: 'Login' }).click();
    await expect(page.getByLabel('Email or username')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Log in with Example' })).toBeVisible();
    // Switch to the register view → confirm-password field appears.
    await page.getByText('Create account').click();
    await expect(page.getByLabel('Confirm password')).toBeVisible();
  });

  test('fly-to box accepts a location without runtime errors', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openShell(page);
    const box = page.getByPlaceholder('Fly to place…');
    await expect(box).toBeVisible();
    // Raw coordinates take the direct path (no network); Enter flies the camera.
    await box.fill('51.5, -0.12');
    await box.press('Enter');
    expect(errors, `runtime errors:\n${errors.join('\n')}`).toEqual([]);
  });

  test('MapLibre renderer activates with the deck.gl overlay on it', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openShell(page);
    // Switch renderer Cesium → MapLibre via the map-corner control's Select.
    await page.getByRole('button', { name: 'Basemap & renderer' }).click();
    await page.locator('input[aria-label="Renderer"]').click();
    await page.getByRole('option', { name: 'MapLibre' }).click();
    await expect(page.locator('#maplibre-container canvas').first()).toBeVisible({
      timeout: 10000,
    });
    // deck.gl has no renderer of its own: it interleaves into that map
    await page.waitForFunction(() => !!window.__viewtopiaDeckOverlay, null, { timeout: 30000 });
    expect(errors, `runtime errors:\n${errors.join('\n')}`).toEqual([]);
  });

  test('dashboards need an open project', async ({ page }) => {
    // Dashboards live in project state on the server now; standalone has no
    // project, so the panel says so and refuses creation. The create-and-add
    // -widget flow is platform e2e territory.
    await openShell(page);
    await openTool(page, 'Tools', 'Dashboards');
    await expect(page.getByText(/dashboards live in a project/i)).toBeVisible();
    await expect(page.getByRole('button', { name: 'New Dashboard' })).toBeDisabled();
  });
});
