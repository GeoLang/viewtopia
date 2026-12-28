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

/** Answers the height profile route, and collects the points of every request. */
export async function serveHeights(page, heightAt) {
  const requested = [];
  await page.route('**/tiles/v1/elevation/profile?**', (route) => {
    const path = new URL(route.request().url()).searchParams.get('path');
    const points = path.split(';').map((point) => point.split(',').map(Number));
    requested.push(points);
    return route.fulfill({
      json: {
        points: points.map(([longitude, latitude], index) => ({
          longitude,
          latitude,
          elevation_m: heightAt(index),
        })),
      },
    });
  });
  return requested;
}
