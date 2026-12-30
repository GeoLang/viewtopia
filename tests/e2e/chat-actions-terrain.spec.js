import { readFileSync } from 'node:fs';
import { test, expect } from './console-guard';

/**
 * A terrain action run from chat-only mode, with no model and no tiletopia: a
 * stored reply carrying the viewer command is replayed by clicking it, the same
 * path a live reply takes, and tiletopia is answered by a route mock.
 *
 *   npx playwright test -c playwright.react.config.js tests/e2e/chat-actions-terrain.spec.js
 */

const CHAT_URL = '/?mode=chat';

const TILE = readFileSync(new URL('fixtures/assets_orthophoto.png', import.meta.url));
const RESULT = { id: 'result', name: 'Visible ground', asset_type: 'imagery', tile_key: 'key', job_id: 'job' };
const AREAS = [{ value: 1, name: 'visible', square_metres: 2_500_000 }];
const ANSWERS = {
  '/tiles/v1/raster-ops': RESULT,
  '/tiles/v1/jobs/job': { status: 'done', progress: 1, error: null },
  '/tiles/v1/assets/result/imagery/tilejson.json': {
    bounds: [-0.14, 51.47, -0.06, 51.53],
    summary: { kind: 'classes', areas: AREAS, other_square_metres: 0 },
  },
};

const SESSION = {
  id: 'chat-terrain-e2e',
  name: 'Session 1',
  messages: [
    { id: 'u1', role: 'user', content: 'what can I see from here?', timestamp: 1 },
    {
      id: 'a1',
      role: 'assistant',
      content: 'Working out the viewshed.',
      timestamp: 2,
      viewerCmds: [
        {
          action: 'run',
          params: {
            name: 'analysis.viewshed',
            args: { lon: -0.1, lat: 51.5, height_m: 10, radius_m: 2500 },
          },
        },
      ],
    },
  ],
  createdAt: 1,
  updatedAt: 2,
};

const resultLayerIds = (page) =>
  page.evaluate(() =>
    (window.__viewtopiaMap.getStyle()?.layers ?? [])
      .map((layer) => layer.id)
      .filter((id) => id.startsWith('ogc-layer-')),
  );

test('a chat viewshed draws its result on the live map', async ({ page }) => {
  // a signed in viewer reads projects and notifications
  await page.route(
    (url) => /^\/(agora|agent|api)\//.test(url.pathname),
    (route) => route.fulfill({ json: [] }),
  );
  await page.route('**/tiles/v1/**', (route, request) => {
    const answer = ANSWERS[new URL(request.url()).pathname];
    return answer ? route.fulfill({ json: answer }) : route.fulfill({ contentType: 'image/png', body: TILE });
  });
  await page.addInitScript((session) => {
    localStorage.setItem('viewtopia-first-run', 'dismissed');
    localStorage.setItem('viewtopia-tour-done', '1');
    const token = `header.${btoa(JSON.stringify({ sub: 'ada' }))}.signature`;
    localStorage.setItem('viewtopia_auth', JSON.stringify({ user: { name: 'ada' }, token }));
    // the dark style is the one served from disk, so MapLibre has real layers
    localStorage.setItem(
      'viewtopia-app',
      JSON.stringify({ state: { basemap: 'dark', renderer: 'maplibre' }, version: 0 }),
    );
    localStorage.setItem(
      'viewtopia-chat',
      JSON.stringify({
        state: { sessions: [session], activeSessionId: session.id },
        version: 0,
      }),
    );
  }, SESSION);

  await page.goto(CHAT_URL);
  await page.waitForFunction(() => !!window.__viewtopiaMap, null, { timeout: 60_000 });
  expect(await resultLayerIds(page)).toEqual([]);

  await page.getByTitle('Click to replay this result on the map').click();

  await expect.poll(() => resultLayerIds(page), { timeout: 30_000 }).toHaveLength(1);
});
