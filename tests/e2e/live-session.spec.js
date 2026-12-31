import { randomUUID } from 'node:crypto';
import { allowConsoleError, test, expect } from './console-guard';
import { PANEL, openMapCardTab, openTool } from './panel-helpers.js';
import { mintToken, signClaims } from '../../scripts/platform-token.mjs';

/**
 * Live multiplayer E2E against the live platform stack (docker-compose.platform.yml).
 *
 * One real browser client driving the viewer UI plus one raw websocket peer in
 * this process. The browser proves the app's own client works through nginx; the
 * peer stands in for the second participant, so the assertions are ordered
 * rather than racing two browsers. Between them this covers nginx's websocket
 * upgrade on /agora/, agora's fan-out, and both directions of the viewtopia
 * client.
 *
 * Run: docker compose -f docker-compose.platform.yml --env-file .env.platform up -d && npm run test:e2e:platform
 */

/** `sub` of the browser's platform token, and the name its own avatar shows. */
const BROWSER_USER = 'live-e2e-browser';

/** `sub` of the member the mention test pings in a second browser context.
 * Unique per run: the stack's database persists locally, and a reused subject
 * would carry unread notifications from earlier runs into the badge count. */
const MENTIONED_USER = `live-e2e-mentioned-${Date.now()}`;

/** Everyone who joins through a share link is called this (agora's GUEST_NAME). */
const GUEST_NAME = 'guest';

/** Marker for the token on a websocket handshake, see src/lib/apiAuth.ts. */
const BEARER_SUBPROTOCOL = 'bearer';

const BROWSER_ANNOTATION = 'placed in the browser';
const PEER_ANNOTATION = 'placed by the peer';

const MESSAGE_TIMEOUT_MS = 15_000;

// no `since`: the peer holds nothing, and claiming since=0 on a document at
// seq 0 reads as already current, so the server would skip the snapshot
function openPeer(origin, documentId, sessionToken) {
  const url = `${origin.replace(/^http/, 'ws')}/agora/ws?doc=${encodeURIComponent(documentId)}`;
  const socket = new WebSocket(url, [BEARER_SUBPROTOCOL, sessionToken]);
  const messages = [];
  socket.addEventListener('message', (event) => messages.push(JSON.parse(String(event.data))));
  const opened = new Promise((resolve, reject) => {
    socket.addEventListener('open', () => resolve());
    socket.addEventListener('error', () =>
      reject(new Error(`the websocket peer could not open ${url}`)),
    );
  });
  return { socket, messages, opened };
}

async function waitForMessage(peer, matches, description) {
  await expect
    .poll(() => peer.messages.some(matches), {
      message: description,
      timeout: MESSAGE_TIMEOUT_MS,
      intervals: [50],
    })
    .toBe(true);
  return peer.messages.find(matches);
}

/** Ops as the peer sees them, whether the server relayed one or a batch. */
function relayedOperations(messages) {
  return messages.flatMap((message) => {
    if (message.type === 'op') return [{ key: message.key, value: message.value }];
    if (message.type === 'batch') return message.ops;
    return [];
  });
}

function waitForOperation(peer, matches, description) {
  return expect
    .poll(() => relayedOperations(peer.messages).find(matches), {
      message: description,
      timeout: MESSAGE_TIMEOUT_MS,
      intervals: [50],
    })
    .toBeTruthy();
}

function nextLiveSocketClose(page) {
  return new Promise((resolve) => {
    page.on('websocket', (socket) => {
      if (socket.url().includes('/agora/ws')) socket.on('close', resolve);
    });
  });
}

async function annotate(page, label) {
  const labelInput = page.getByPlaceholder('Annotation label…');
  if (!(await labelInput.isVisible())) {
    await openTool(page, 'Actions', 'Annotate');
  }
  await labelInput.fill(label);
  await page.getByRole('button', { name: 'Add at center' }).click();
}

const DISTRICTS_FILE = 'districts.geojson';
const DISTRICTS = [
  { name: 'Monaco-Ville', visitors: 100, west: 7.41, east: 7.42 },
  { name: 'Monte Carlo', visitors: 900, west: 7.425, east: 7.435 },
].map(({ name, visitors, west, east }) => ({
  type: 'Feature',
  properties: { name, visitors },
  geometry: {
    type: 'Polygon',
    coordinates: [[[west, 43.73], [east, 43.73], [east, 43.74], [west, 43.74], [west, 43.73]]],
  },
}));
const MONTE_CARLO_CENTRE = [7.43, 43.735];

async function importDistrictsColouredByVisitors(page) {
  await openTool(page, 'Data', 'Data Sources');
  const panel = page.locator(PANEL).filter({ hasText: 'Data Sources' });
  await panel.getByRole('tab', { name: 'Files' }).click();
  await panel.locator('input[type="file"]:not([webkitdirectory])').setInputFiles({
    name: DISTRICTS_FILE,
    mimeType: 'application/geo+json',
    buffer: Buffer.from(JSON.stringify({ type: 'FeatureCollection', features: DISTRICTS })),
  });
  await expect(panel.getByTestId('import-status')).toHaveText(`${DISTRICTS_FILE}: 2 features`);
  await page.keyboard.press('Escape');

  await openMapCardTab(page, /^Layers/);
  await page.getByTestId('agent-layer-chevron').click();
  await page.getByTestId('agent-layer-symbology-kind').click();
  await page.getByRole('option', { name: 'Graduated' }).click();
  await openMapCardTab(page, 'Legend');
  await expect(page.getByTestId('legend-layer')).toContainText('by visitors');
}

function drawnDistrictColours(page) {
  return page.evaluate(() => {
    const map = window.__viewtopiaMap;
    const fills = (map?.getStyle()?.layers ?? [])
      .map((layer) => layer.id)
      .filter((id) => id.startsWith('agent-layer-') && id.endsWith('-fill'));
    if (fills.length === 0) return 0;
    const drawn = map.queryRenderedFeatures({ layers: fills });
    return new Set(drawn.map((feature) => feature.properties.fill)).size;
  });
}

async function clickMap(page, [longitude, latitude]) {
  const point = await page.evaluate(([lng, lat]) => {
    const map = window.__viewtopiaMap;
    const { x, y } = map.project([lng, lat]);
    const canvas = map.getCanvas().getBoundingClientRect();
    return { x: x + canvas.x, y: y + canvas.y };
  }, [longitude, latitude]);
  await page.mouse.click(point.x, point.y);
}

const annotationLabelled = (label) => (operation) =>
  operation.key.startsWith('annotations/') && operation.value?.label === label;

test.describe('Live multiplayer — live platform stack', () => {
  let peer = null;

  // an open socket keeps the worker alive past the test
  test.afterEach(() => {
    peer?.socket.close();
    peer = null;
  });

  test('an edit travels between the browser client and a second peer', async ({ page }) => {
    test.setTimeout(120_000);

    // agora refuses to start without the shared secret, so a stack running
    // without one cannot serve this test at all
    const token = mintToken({ role: 'editor', sub: BROWSER_USER });
    expect(token, 'PLATFORM_JWT_SECRET is not set, so no live session can be opened').toBeTruthy();

    const documentName = `live-e2e-${Date.now()}`;
    const session = { user: { name: BROWSER_USER }, token };
    await page.addInitScript((seed) => {
      localStorage.setItem('viewtopia-tour-done', '1');
      localStorage.setItem('viewtopia_auth', JSON.stringify(seed));
    }, session);
    await page.goto('/');

    await page.getByRole('button', { name: 'Live', exact: true }).click();
    await page.getByPlaceholder('New live map name…').fill(documentName);
    await page.getByTestId('start-live-session').click();

    // the name reaches this badge only through agora's snapshot, so the
    // websocket upgrade and the document read both worked
    await expect(page.getByTestId('live-document-name')).toHaveText(documentName);

    await page.getByRole('button', { name: 'Share this live map' }).click();
    await page.getByText('Can edit', { exact: true }).click();
    await page.getByTestId('create-share-link').click();
    const shareUrl = await page.getByTestId('share-link').inputValue();
    await page.keyboard.press('Escape');

    const origin = new URL(page.url()).origin;
    const shareToken = new URL(shareUrl).searchParams.get('live');
    const resolved = await fetch(
      `${origin}/agora/links/${encodeURIComponent(shareToken)}`,
    ).then((response) => response.json());
    expect(resolved.role).toBe('edit');

    peer = openPeer(origin, resolved.doc, resolved.sessionToken);
    await peer.opened;

    const snapshot = await waitForMessage(
      peer,
      (message) => message.type === 'snapshot',
      'the peer never got a snapshot',
    );
    expect(snapshot.state.meta.name).toBe(documentName);
    expect(snapshot.role).toBe('edit');

    // the browser learns about the peer from the peers frame agora fans out
    await expect(page.getByTestId('live-peers').getByLabel(GUEST_NAME)).toBeVisible();

    await openTool(page, 'Actions', 'Annotate');
    const annotatePanel = page.locator(PANEL).filter({ has: page.getByTestId('annotate-count') });

    await page.getByPlaceholder('Annotation label…').fill(BROWSER_ANNOTATION);
    await page.getByRole('button', { name: 'Add at center' }).click();
    await expect(page.getByTestId('annotate-count')).toHaveText('1');

    await waitForOperation(
      peer,
      (operation) =>
        operation.key.startsWith('annotations/') && operation.value?.label === BROWSER_ANNOTATION,
      'the browser edit never reached the peer',
    );

    const fromPeer = {
      id: randomUUID(),
      label: PEER_ANNOTATION,
      color: '#34d399',
      lat: 43.7325,
      lng: 7.4198,
      createdAt: Date.now(),
    };
    const clientSeq = 1;
    peer.socket.send(
      JSON.stringify({
        type: 'op',
        clientSeq,
        key: `annotations/${fromPeer.id}`,
        value: fromPeer,
      }),
    );
    await waitForMessage(
      peer,
      (message) => message.type === 'ack' && message.clientSeq === clientSeq,
      'agora never acked the peer edit',
    );

    await expect(page.getByTestId('annotate-count')).toHaveText('2');
    await expect(annotatePanel.getByText(PEER_ANNOTATION)).toBeVisible();
  });

  test('a member and a guest keep their edits when their tokens expire', async ({ page, browser }) => {
    // agora checks an open socket every 60 seconds and accepts a token for 60 seconds past its exp
    const ACCESS_END_TIMEOUT_MS = 150_000;
    test.setTimeout(ACCESS_END_TIMEOUT_MS + 90_000);
    allowConsoleError(page, /the server responded with a status of 401/);

    const lastingToken = mintToken({ role: 'editor', sub: BROWSER_USER });
    expect(lastingToken, 'PLATFORM_JWT_SECRET is not set, so no live session can be opened').toBeTruthy();
    const expiringToken = mintToken({ role: 'editor', sub: BROWSER_USER, ttlSec: 25 });

    const documentName = `expiry-e2e-${Date.now()}`;
    const memberSocketClosed = nextLiveSocketClose(page);
    await page.addInitScript((seed) => {
      localStorage.setItem('viewtopia-tour-done', '1');
      localStorage.setItem('viewtopia_auth', JSON.stringify(seed));
    }, { user: { name: BROWSER_USER }, token: expiringToken });
    await page.goto('/');
    await page.getByRole('button', { name: 'Live', exact: true }).click();
    await page.getByPlaceholder('New live map name…').fill(documentName);
    await page.getByTestId('start-live-session').click();
    await expect(page.getByTestId('live-document-name')).toHaveText(documentName);

    const origin = new URL(page.url()).origin;
    const authorization = { Authorization: `Bearer ${lastingToken}` };
    const documents = await fetch(`${origin}/agora/documents`, { headers: authorization }).then(
      (response) => response.json(),
    );
    const documentId = documents.find((entry) => entry.name === documentName)?.id;
    const link = await fetch(`${origin}/agora/documents/${documentId}/links`, {
      method: 'POST',
      headers: { ...authorization, 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'edit' }),
    }).then((response) => response.json());

    const guestContext = await browser.newContext();
    const guest = await guestContext.newPage();
    const guestSocketClosed = nextLiveSocketClose(guest);
    // a guest session lasts 12 hours, so the first one is signed again with an exp that has passed
    await guest.route('**/agora/links/*', async (route) => {
      const response = await route.fetch();
      const resolved = await response.json();
      const claims = JSON.parse(Buffer.from(resolved.sessionToken.split('.')[1], 'base64url').toString());
      const exp = Math.floor(Date.now() / 1000) - 30;
      await route.fulfill({ response, json: { ...resolved, sessionToken: signClaims({ ...claims, exp }) } });
    }, { times: 1 });
    await guest.addInitScript(() => localStorage.setItem('viewtopia-tour-done', '1'));
    await guest.goto(`${origin}/?live=${encodeURIComponent(link.token)}`);
    await expect(guest.getByTestId('live-document-name')).toHaveText(documentName);

    const resolved = await fetch(`${origin}/agora/links/${encodeURIComponent(link.token)}`).then(
      (response) => response.json(),
    );
    peer = openPeer(origin, resolved.doc, resolved.sessionToken);
    await peer.opened;

    await guestSocketClosed;
    await annotate(guest, 'guest, after the token expired');
    await waitForOperation(
      peer,
      annotationLabelled('guest, after the token expired'),
      'the guest did not reconnect with a new session',
    );

    await memberSocketClosed;
    const loginForm = page.getByRole('dialog', { name: 'Login' });
    await loginForm.waitFor();
    await page.keyboard.press('Escape');
    await annotate(page, 'member, signed out');
    await page.route('**/api/v1/auth/login', (route) =>
      route.fulfill({ json: { token: lastingToken, user: { name: BROWSER_USER } } }),
    );
    await page.getByRole('button', { name: 'Login', exact: true }).click();
    await loginForm.getByLabel('Email or username').fill(BROWSER_USER);
    await loginForm.getByRole('textbox', { name: 'Password' }).fill('not checked here');
    await loginForm.getByRole('button', { name: 'Login', exact: true }).click();
    await waitForOperation(
      peer,
      annotationLabelled('member, signed out'),
      'the edit made while signed out never reached the peer',
    );

    await guestContext.close();
  });

  test('a mention reaches the member through the notifications bell', async ({
    page,
    browser,
  }) => {
    test.setTimeout(120_000);

    const authorToken = mintToken({ role: 'editor', sub: BROWSER_USER });
    const memberToken = mintToken({ role: 'editor', sub: MENTIONED_USER });
    expect(authorToken, 'PLATFORM_JWT_SECRET is not set, so no live session can be opened').toBeTruthy();

    const documentName = `mention-e2e-${Date.now()}`;
    await page.addInitScript((seed) => {
      localStorage.setItem('viewtopia-tour-done', '1');
      localStorage.setItem('viewtopia_auth', JSON.stringify(seed));
    }, { user: { name: BROWSER_USER }, token: authorToken });
    await page.goto('/');

    await page.getByRole('button', { name: 'Live', exact: true }).click();
    await page.getByPlaceholder('New live map name…').fill(documentName);
    await page.getByTestId('start-live-session').click();
    await expect(page.getByTestId('live-document-name')).toHaveText(documentName);

    const origin = new URL(page.url()).origin;
    const documents = await fetch(`${origin}/agora/documents`, {
      headers: { Authorization: `Bearer ${authorToken}` },
    }).then((response) => response.json());
    const documentId = documents.find((entry) => entry.name === documentName)?.id;
    expect(documentId).toBeTruthy();
    const added = await fetch(
      `${origin}/agora/documents/${documentId}/members/${encodeURIComponent(MENTIONED_USER)}`,
      {
        method: 'PUT',
        headers: { Authorization: `Bearer ${authorToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'view' }),
      },
    );
    expect(added.status).toBe(204);

    // reopening the panel refetches the member list the suggestions come from
    await page.getByRole('button', { name: 'Comments on this live map' }).click();
    const compose = page.getByTestId('comment-compose');
    await compose.fill('flagging this for ');
    await compose.pressSequentially('@');
    await page.getByTestId(`mention-option-${MENTIONED_USER}`).click();
    await expect(compose).toHaveValue(`flagging this for @${MENTIONED_USER} `);
    await page.getByTestId('comment-submit').click();
    await expect(page.getByTestId('comment-count')).toHaveText('1');

    // the mentioned member finds out in their own browser, with no live socket
    const memberContext = await browser.newContext();
    const memberPage = await memberContext.newPage();
    await memberPage.addInitScript((seed) => {
      localStorage.setItem('viewtopia-tour-done', '1');
      localStorage.setItem('viewtopia-first-run', 'dismissed');
      localStorage.setItem('viewtopia_auth', JSON.stringify(seed));
    }, { user: { name: MENTIONED_USER }, token: memberToken });
    await memberPage.goto('/');

    await expect(memberPage.getByTestId('notifications-unread')).toContainText('1');
    await memberPage.getByTestId('notifications-bell').click();
    const entry = memberPage.getByTestId('notification-entry');
    await expect(entry).toContainText(BROWSER_USER);
    await expect(entry).toContainText(documentName);

    await entry.click();
    await expect(memberPage.getByTestId('live-document-name')).toHaveText(documentName);
    const commentsPanel = memberPage.getByTestId('live-comments-panel');
    await expect(commentsPanel.getByText(`@${MENTIONED_USER}`)).toBeVisible();

    await memberContext.close();
  });

  test('a comment deep link opens the document at its thread', async ({
    page,
    context,
    browser,
  }) => {
    test.setTimeout(120_000);

    const authorToken = mintToken({ role: 'editor', sub: BROWSER_USER });
    const memberToken = mintToken({ role: 'editor', sub: MENTIONED_USER });
    expect(authorToken, 'PLATFORM_JWT_SECRET is not set, so no live session can be opened').toBeTruthy();
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);

    const documentName = `deep-link-e2e-${Date.now()}`;
    await page.addInitScript((seed) => {
      localStorage.setItem('viewtopia-tour-done', '1');
      localStorage.setItem('viewtopia_auth', JSON.stringify(seed));
    }, { user: { name: BROWSER_USER }, token: authorToken });
    await page.goto('/');

    await page.getByRole('button', { name: 'Live', exact: true }).click();
    await page.getByPlaceholder('New live map name…').fill(documentName);
    await page.getByTestId('start-live-session').click();
    await expect(page.getByTestId('live-document-name')).toHaveText(documentName);

    const origin = new URL(page.url()).origin;
    const documents = await fetch(`${origin}/agora/documents`, {
      headers: { Authorization: `Bearer ${authorToken}` },
    }).then((response) => response.json());
    const documentId = documents.find((entry) => entry.name === documentName)?.id;
    const added = await fetch(
      `${origin}/agora/documents/${documentId}/members/${encodeURIComponent(MENTIONED_USER)}`,
      {
        method: 'PUT',
        headers: { Authorization: `Bearer ${authorToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: 'view' }),
      },
    );
    expect(added.status).toBe(204);

    await page.getByRole('button', { name: 'Comments on this live map' }).click();
    await page.getByTestId('comment-compose').fill('deep link me');
    await page.getByTestId('comment-anchor-toggle').click();
    await page.getByTestId('comment-submit').click();
    await expect(page.getByTestId('comment-count')).toHaveText('1');

    await page.getByTestId('comment-copy-link').click();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(link).toContain(`doc=${documentId}`);
    expect(link).toContain('comment=');

    // the member follows the link in their own browser: same document, the
    // linked thread ringed, the panel read only because their role is view
    const memberContext = await browser.newContext();
    const memberPage = await memberContext.newPage();
    await memberPage.addInitScript((seed) => {
      localStorage.setItem('viewtopia-tour-done', '1');
      localStorage.setItem('viewtopia-first-run', 'dismissed');
      localStorage.setItem('viewtopia_auth', JSON.stringify(seed));
    }, { user: { name: MENTIONED_USER }, token: memberToken });
    await memberPage.goto(link);

    await expect(memberPage.getByTestId('live-document-name')).toHaveText(documentName);
    const commentsPanel = memberPage.getByTestId('live-comments-panel');
    await expect(commentsPanel.getByText('deep link me')).toBeVisible();
    await expect(memberPage.locator('[data-testid="comment-thread"][data-highlighted]')).toBeVisible();
    await expect(memberPage.getByTestId('comments-read-only')).toBeVisible();

    await memberContext.close();
  });

  test('a view link embed renders the map with no chrome', async ({ page, browser }) => {
    test.setTimeout(120_000);

    const authorToken = mintToken({ role: 'editor', sub: BROWSER_USER });
    expect(authorToken, 'PLATFORM_JWT_SECRET is not set, so no live session can be opened').toBeTruthy();

    const documentName = `embed-e2e-${Date.now()}`;
    await page.addInitScript((seed) => {
      localStorage.setItem('viewtopia-tour-done', '1');
      localStorage.setItem('viewtopia_auth', JSON.stringify(seed));
    }, { user: { name: BROWSER_USER }, token: authorToken });
    await page.goto('/');

    await page.getByRole('button', { name: 'Live', exact: true }).click();
    await page.getByPlaceholder('New live map name…').fill(documentName);
    await page.getByTestId('start-live-session').click();
    await expect(page.getByTestId('live-document-name')).toHaveText(documentName);

    const origin = new URL(page.url()).origin;
    const documents = await fetch(`${origin}/agora/documents`, {
      headers: { Authorization: `Bearer ${authorToken}` },
    }).then((response) => response.json());
    const documentId = documents.find((entry) => entry.name === documentName)?.id;
    const minted = await fetch(`${origin}/agora/documents/${documentId}/links`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authorToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'view' }),
    }).then((response) => response.json());

    // an anonymous visitor inside the iframe: no sign in, no chrome, live map,
    // landing at the camera the link carries
    const monacoHash = 'cam=7.42207,43.72750,20000.00000,0.00000,-90.00000&renderer=maplibre';
    const visitorContext = await browser.newContext();
    const visitor = await visitorContext.newPage();
    await visitor.goto(`${origin}/?live=${encodeURIComponent(minted.token)}&embed=1#${monacoHash}`);

    const badge = visitor.getByTestId('embed-badge');
    await expect(badge).toBeVisible();
    await expect(badge).toContainText(documentName);
    const exitHref = await badge.getByRole('link', { name: 'Open in ViewTopia' }).getAttribute('href');
    expect(exitHref).toContain(`live=${encodeURIComponent(minted.token)}`);
    expect(exitHref).not.toContain('embed=');

    await expect(visitor.getByRole('button', { name: 'Live', exact: true })).toBeHidden();
    await expect(visitor.getByRole('tab', { name: 'Analysis' })).toBeHidden();
    await expect(visitor.locator('canvas').first()).toBeVisible();

    await expect
      .poll(
        () =>
          visitor.evaluate(() => {
            const map = window.__viewtopiaMap;
            if (!map) return false;
            const center = map.getCenter();
            return Math.abs(center.lng - 7.42207) < 0.5 && Math.abs(center.lat - 43.7275) < 0.5;
          }),
        { message: 'the embed never landed at the camera the link carries', timeout: 15_000 },
      )
      .toBe(true);

    await visitorContext.close();
  });

  test('a visitor on a view link gets the coloured layer, its legend and details on click', async ({
    page,
    browser,
  }) => {
    test.setTimeout(180_000);

    const token = mintToken({ role: 'editor', sub: BROWSER_USER });
    expect(token, 'PLATFORM_JWT_SECRET is not set, so no live session can be opened').toBeTruthy();
    await page.addInitScript((seed) => {
      localStorage.setItem('viewtopia-tour-done', '1');
      localStorage.setItem('viewtopia_auth', JSON.stringify(seed));
    }, { user: { name: BROWSER_USER }, token });
    await page.goto('/');

    const documentName = `visitor-e2e-${Date.now()}`;
    await page.getByRole('button', { name: 'Live', exact: true }).click();
    await page.getByPlaceholder('New live map name…').fill(documentName);
    await page.getByTestId('start-live-session').click();
    await expect(page.getByTestId('live-document-name')).toHaveText(documentName);
    await importDistrictsColouredByVisitors(page);

    await page.getByRole('button', { name: 'Share this live map' }).click();
    await page.getByTestId('create-share-link').click();
    const viewLink = await page.getByTestId('share-link').inputValue();
    const embedSnippet = await page.getByTestId('embed-snippet').inputValue();
    const embedLink = /src="([^"]+)"/.exec(embedSnippet)[1];

    for (const [shape, link] of [['full page', viewLink], ['embed', embedLink]]) {
      await test.step(shape, async () => {
        const visitorContext = await browser.newContext();
        const visitor = await visitorContext.newPage();
        await visitor.goto(link);
        await expect
          .poll(() => drawnDistrictColours(visitor), {
            message: 'the visitor never got both districts in different colours',
          })
          .toBe(2);

        if (shape === 'full page') await openMapCardTab(visitor, 'Legend');
        else await expect(visitor.getByTestId('embed-legend')).toBeVisible();
        const legend = visitor.getByTestId('legend-layer');
        await expect(legend).toContainText('districts');
        await expect(legend).toContainText('by visitors');
        await expect(legend.getByTestId('legend-swatch').first()).toBeVisible();

        await clickMap(visitor, MONTE_CARLO_CENTRE);
        const details = visitor.locator(PANEL).filter({ hasText: 'Feature Info' });
        await expect(details).toContainText('Monte Carlo');
        await expect(details).toContainText('900');
        await expect(details).not.toContainText('rgb(');
        await visitorContext.close();
      });
    }
  });
});
