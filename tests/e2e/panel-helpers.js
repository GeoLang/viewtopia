import { expect } from '@playwright/test';

/**
 * Shared pieces of the panel sweeps (panel-sweep.spec.js, plugin-sweep.spec.js).
 */

/**
 * A panel is a Paper appended next to the viewer, a right-anchored card
 * portaled into the dock column, or a modal in a portal.
 */
export const PANEL =
  'main > [class*="mantine-Paper-root"], .panel-dock [class*="mantine-Paper-root"]:not([class*="mantine-Paper-root"] *), [class*="mantine-Modal-content"]';

export const MAP_CARD = '[data-map-card]';

export async function openMapCardTab(page, label) {
  const card = page.locator(MAP_CARD);
  await expect(card).toBeVisible();
  if ((await card.getAttribute('data-map-card')) === 'folded') await card.click();
  await card.getByRole('tab', { name: label }).click();
}

/**
 * The renderer and basemap selects live in a popover behind the map-corner
 * button. Selecting an option closes it (the select's dropdown is a portal,
 * so the click lands outside the popover), so reopen before every use.
 */
export async function openBasemapRendererControl(page) {
  await page.getByRole('button', { name: 'Basemap & renderer' }).click();
}

export async function openTool(page, group, label) {
  const tab = page.locator('header').getByRole('tab', { name: group, exact: true });
  if ((await tab.getAttribute('aria-selected')) !== 'true') await tab.click();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  const tool = page.locator('header').getByRole('button', { name: label, exact: true });
  const more = page.locator('header').getByRole('button', { name: 'More', exact: true });
  await expect(tool.or(more).first()).toBeVisible();
  if (await tool.isVisible()) {
    await tool.click();
    return;
  }
  await more.click();
  await page.getByRole('menuitem', { name: label, exact: true }).click();
}

export async function openPreference(page, label) {
  await page.getByRole('button', { name: 'Preferences' }).click();
  await page.getByRole('menuitem', { name: label }).click();
  // the dropdown overlays the panel, so a click can land on a menu item until it unmounts
  await expect(page.locator('[class*="mantine-Menu-dropdown"]')).toHaveCount(0);
}

export async function openMoreTool(page, label) {
  if (label === 'Share Link') await page.getByRole('button', { name: 'Share', exact: true }).click();
  else await openPreference(page, label);
}

export async function openApp(page) {
  // this stack runs no geolang-api, so nginx answers the viewer's per-page-load
  // /agent/health probe with a 502 and chrome logs it as a console error. A 2xx is the
  // only answer it does not log, and useBackendDiscovery reads res.ok alone, so the
  // agent reads as reachable here. Only the header's sync indicator reads that.
  await page.route('**/agent/health', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '{"status":"stubbed"}' }),
  );

  // sibyl's session endpoints, which a send attaches to before its run. Same
  // reason as above: unstubbed they are 502s, and the console guard counts those.
  await page.route('**/agent/sessions**', (route) => {
    if (route.request().url().endsWith('/sessions/new')) {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: '{"id":"e2e-session","name":"Session 1"}',
      });
    }
    // switch, rename and delete answer no content
    return route.fulfill({ status: 204 });
  });

  // same reason for the Settings panel's model list: without this the 502 is a
  // console error in every test that opens the panel. An empty list is what a
  // stack with no agent service really offers, and the section reads Unavailable.
  await page.route('**/agent/models', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{"active":null,"profiles":[]}',
    }),
  );

  // the notifications bell polls this whenever a test signs in, and these
  // suites seed tokens agora's secret never signed, so the real answer is a
  // 401 chrome logs as a console error. No mentions is the honest stub.
  await page.route('**/agora/notifications', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );

  // same reason: the layers card lists the server tilesets as soon as a test signs in
  await page.route('**/tiles/v1/tilesets', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );

  await page.addInitScript(() => {
    // zustand/persist store for useAppStore ('viewtopia-app'); merge() backfills
    // every key we leave out
    localStorage.setItem(
      'viewtopia-app',
      JSON.stringify({
        state: { renderer: 'cesium' },
        version: 0,
      }),
    );
  });
  await page.goto('/');
  // the shell paints behind a booting Cesium, which four parallel swiftshader
  // workers slow past the 5s default
  await expect(page.getByRole('tab', { name: 'Analysis' })).toBeVisible({ timeout: 60000 });
  // let the seeded Cesium renderer finish booting, so its errors land in no
  // test but this one and panels that read the live viewer see it
  await page.waitForFunction(() => !!window.__viewtopiaViewer, null, { timeout: 60000 });
}
