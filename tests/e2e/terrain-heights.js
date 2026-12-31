import { terrariumPath, terrariumPng, TILE_SOURCES_HEADER } from '../terrariumPng.js';

export async function signIn(page, token) {
  await page.addInitScript(
    (session) => localStorage.setItem('viewtopia_auth', JSON.stringify(session)),
    { user: { name: 'ada' }, token },
  );
}

/** Empty answers from every service, for a suite that runs without them. */
export async function serveEmptyServices(page) {
  await page.route(
    (url) => /^\/(agora|agent|tiles|api)\//.test(url.pathname),
    (route, request) => {
      const { pathname } = new URL(request.url());
      if (pathname.endsWith('/health')) return route.fulfill({ json: { status: 'stubbed' } });
      if (pathname === '/agent/models') return route.fulfill({ json: { active: null, profiles: [] } });
      if (pathname === '/agent/sessions/new') return route.fulfill({ json: { id: 's-1', name: 'Session 1' } });
      return route.fulfill({ json: [] });
    },
  );
}

export async function serveHeights(page, heightAt) {
  const requested = [];
  await page.route('https://s3.amazonaws.com/elevation-tiles-prod/**', (route) => {
    const path = terrariumPath(route.request().url());
    requested.push(path);
    return route.fulfill({
      contentType: 'image/png',
      headers: {
        'access-control-allow-origin': '*',
        'access-control-expose-headers': TILE_SOURCES_HEADER,
        [TILE_SOURCES_HEADER]: 'srtm/N51W001.tif',
      },
      body: terrariumPng(path, heightAt),
    });
  });
  return requested;
}

const zigzag = (value) => (value << 1) ^ (value >> 31);

export function flatQuantizedMesh() {
  const EARTH_RADIUS = 6_378_137;
  const CORNER = 32767;
  const header = Buffer.alloc(88);
  header.writeDoubleLE(EARTH_RADIUS, 56);
  header.writeDoubleLE(EARTH_RADIUS * 2, 64);
  const corners = 4;
  const steps = [
    [0, CORNER, -CORNER, CORNER],
    [0, 0, CORNER, 0],
    [0, 0, 0, 0],
  ];
  const triangles = [0, 0, 0, 1, 2, 0];
  const edges = [[0, 2], [0, 1], [1, 3], [2, 3]];
  const count = (value) => new Uint32Array([value]);
  const shorts = (values) => Uint16Array.from(values);
  return Buffer.concat(
    [
      header,
      count(corners),
      shorts(steps.flat().map(zigzag)),
      count(triangles.length / 3),
      shorts(triangles),
      ...edges.flatMap((edge) => [count(edge.length), shorts(edge)]),
    ].map((part) => Buffer.from(part.buffer, part.byteOffset, part.byteLength)),
  );
}
