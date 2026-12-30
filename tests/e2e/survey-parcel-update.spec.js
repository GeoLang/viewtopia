import { test, expect, allowConsoleError } from './console-guard';
import { openTool } from './panel-helpers';

const BOOT_TIMEOUT = 60_000;
const PROJECT_ID = 'p-1';
const COURSES = [
  ['North 90° 00\' 00" East', '100.25'],
  ['0', '200.50'],
  ['S 90°00\'00" W', '100.25'],
  ['180-00-00', '200.5'],
];

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

function dataset(name, geometryType) {
  return {
    id: name,
    name: `${name} ${PROJECT_ID}`,
    geometry_type: geometryType,
    project_id: PROJECT_ID,
    visibility: 'private',
    created_by: 'ada',
    branchId: `${name}-main`,
    features: new Map(),
    commits: [],
  };
}

function commit(target, operations) {
  for (const operation of operations) {
    if (operation.type === 'delete') target.features.delete(operation.feature_id);
    else target.features.set(operation.feature_id, operation);
  }
  const id = `${target.branchId}-${target.commits.length + 1}`;
  target.commits.push({ id, operations });
  return { id };
}

const headOf = ({ commits }) => commits.at(-1)?.id ?? null;

async function routePtolemy(page) {
  const parcels = dataset('Survey parcels', 'polygon');
  const lines = dataset('Survey parcel lines', 'linestring');
  const datasets = [parcels, lines];
  const project = {
    id: PROJECT_ID,
    workspace_id: 'w-1',
    name: 'Sherburne',
    created_by: 'ada',
    created_at: '2026-08-01T00:00:00Z',
    updated_at: '2026-08-01T00:00:00Z',
    role: 'editor',
  };

  let savedMap = null;

  await page.route(
    (url) => url.pathname.startsWith('/api/v1/'),
    (route, request) => {
      const path = decodeURIComponent(new URL(request.url()).pathname).replace('/api/v1', '');
      const [, collection, id, resource, featureId, native] = path.split('/');
      const body = request.postDataJSON();
      if (path === '/workspaces') return json(route, []);
      if (path === '/projects') return json(route, [project]);
      if (path === '/datasets') return json(route, datasets);
      if (path === `/projects/${PROJECT_ID}/state/map`) {
        if (request.method() === 'PUT') {
          savedMap = { value: body, updated_at: new Date().toISOString(), updated_by: 'ada' };
        }
        return savedMap ? json(route, savedMap) : json(route, { error: 'not found' }, 404);
      }
      if (path === '/commits') {
        const written = body.branches.map((branch) => ({
          ...branch,
          target: datasets.find(({ branchId }) => branchId === branch.branch_id),
        }));
        if (written.some((branch) => branch.expected_head !== headOf(branch.target))) {
          return json(route, { error: 'a newer commit' }, 409);
        }
        return json(route, written.map(({ target, operations }) => commit(target, operations)), 201);
      }
      if (collection === 'diff') {
        const { commits } = datasets.find((candidate) => headOf(candidate) === resource);
        const from = commits.findIndex((candidate) => candidate.id === id);
        const operations = commits.slice(from + 1).flatMap((later) => later.operations);
        return json(route, {
          operations: operations.map(({ feature_id }) => ({ Update: { feature_id } })),
        });
      }
      if (collection === 'datasets' && resource === 'branches') {
        return json(route, [{ id: `${id}-main`, name: 'main' }]);
      }
      const target = datasets.find(({ branchId }) => branchId === id);
      if (!target) return route.fulfill({ status: 404, body: `no fixture for ${path}` });
      if (!resource) return json(route, { id, head: headOf(target) });
      if (resource === 'commit') return json(route, commit(target, body.operations), 201);
      const feature = target.features.get(featureId);
      if (native) return json(route, feature);
      if (feature) return json(route, feature);
      const listed = [...target.features.values()].map((stored) => ({
        id: stored.feature_id,
        geometry_wkb: [...Buffer.from(stored.geometry_wkb_hex, 'hex')],
        properties: stored.properties,
      }));
      return json(route, featureId === 'bbox' ? listed : { features: listed });
    },
  );
  return { parcels, lines };
}

async function routeOtherServices(page) {
  await page.route(
    (url) => /^\/(agora|agent|tiles)\//.test(url.pathname),
    (route, request) => {
      const { pathname } = new URL(request.url());
      if (pathname.endsWith('/health')) return json(route, { status: 'stubbed' });
      if (pathname === '/agent/models') return json(route, { active: null, profiles: [] });
      if (pathname === '/agent/sessions/new') return json(route, { id: 's-1', name: 'Session 1' });
      return json(route, []);
    },
  );
}

async function saveAndOpenLot4(page) {
  // ptolemy answers 404 for a map nobody has saved, and chromium logs it as an error
  allowConsoleError(page, /Failed to load resource.*\/state\//);
  const stored = await routePtolemy(page);
  await routeOtherServices(page);
  await page.addInitScript(() => {
    localStorage.setItem('viewtopia-first-run', 'dismissed');
    localStorage.setItem('viewtopia-tour-done', '1');
    const token = `header.${btoa(JSON.stringify({ sub: 'ada' }))}.signature`;
    localStorage.setItem('viewtopia_auth', JSON.stringify({ user: { name: 'ada' }, token }));
  });
  await page.goto('/');
  await page.waitForFunction(() => !!window.__viewtopiaMap, null, { timeout: BOOT_TIMEOUT });
  await openTool(page, 'Plugins', 'Survey');
  const panel = page
    .locator('main')
    .locator('[class*="mantine-Paper-root"]')
    .filter({ hasText: 'Projected CRS' });
  const pick = async (label, option) => {
    await panel.getByRole('combobox', { name: label }).click();
    await page.getByRole('option', { name: option, exact: true }).click();
  };
  await pick('Deed unit', 'US survey foot');
  await panel.getByLabel('Projected CRS').fill('EPSG:26850');
  await panel.getByLabel('Start easting').fill('2624666.120');
  await panel.getByLabel('Start northing').fill('656166');
  for (const [index, [direction, distance]] of COURSES.entries()) {
    if (index > 0) await panel.getByRole('button', { name: 'Add course' }).click();
    await panel.getByLabel(`Course ${index + 1} direction`).fill(direction);
    await panel.getByLabel(`Course ${index + 1} distance`).fill(distance);
  }
  await panel.getByRole('button', { name: 'Saved parcels' }).click();
  await panel.getByLabel('Parcel name').fill('Lot 4');
  await panel.getByRole('button', { name: 'Save parcel' }).click();
  await expect(panel.getByTestId('survey-saved')).toHaveText('Saved in Sherburne');

  await panel.getByLabel('Course 1 direction').fill('45');
  await panel.getByLabel('Start easting').fill('1');
  await pick('Saved parcel', 'Lot 4');
  await panel.getByRole('button', { name: 'Open deed' }).click();
  await expect(panel.getByLabel('Start easting')).toHaveValue('2624666.120');
  return { ...stored, panel };
}

const distancesIn = ({ features }) =>
  [...features.values()]
    .sort((first, second) => first.properties.course - second.properties.course)
    .map(({ properties }) => Number(properties.Distance.toFixed(6)));

test('a saved parcel opens as it was entered, and its changes replace it', async ({ page }) => {
  const { panel, parcels, lines } = await saveAndOpenLot4(page);
  for (const [index, [direction, distance]] of COURSES.entries()) {
    await expect(panel.getByLabel(`Course ${index + 1} direction`)).toHaveValue(direction);
    await expect(panel.getByLabel(`Course ${index + 1} distance`)).toHaveValue(distance);
  }
  const [parcelId] = parcels.features.keys();
  const lineIds = [...lines.features.keys()].sort();

  await panel.getByLabel('Course 1 distance').fill('150');
  await panel.getByLabel('Course 3 distance').fill('150');
  await panel.getByRole('button', { name: 'Save changes to Lot 4' }).click();
  await expect(panel.getByTestId('survey-saved')).toHaveText('Changes saved in Sherburne');

  expect([...parcels.features.keys()]).toEqual([parcelId]);
  const parcel = parcels.features.get(parcelId);
  expect(parcel.native_srid).toBe(26850);
  expect(parcel.properties.acres).toBeCloseTo((150 * 200.5) / 43560, 4);
  expect([...lines.features.keys()].sort()).toEqual(lineIds);
  expect(distancesIn(lines)).toEqual([150, 200.5, 150, 200.5]);

  await panel.getByLabel('Course 1 distance').fill('1');
  await panel.getByRole('button', { name: 'Open deed' }).click();
  await expect(panel.getByLabel('Course 1 distance')).toHaveValue('150');
});

test('changes to a parcel that someone else changed after it was opened are refused', async ({
  page,
}) => {
  const { panel, parcels, lines } = await saveAndOpenLot4(page);
  const theirs = [...lines.features.values()].find(({ properties }) => properties.course === 2);
  commit(lines, [{ ...theirs, properties: { ...theirs.properties, Distance: 210 } }]);

  await panel.getByLabel('Course 1 distance').fill('90');
  await panel.getByRole('button', { name: 'Save changes to Lot 4' }).click();
  await expect(panel.getByText('"Lot 4" was changed after you opened it')).toBeVisible();
  await expect(panel.getByTestId('survey-saved')).toHaveCount(0);
  await expect(panel.getByLabel('Course 1 distance')).toHaveValue('90');
  expect(distancesIn(lines)).toEqual([100.25, 210, 100.25, 200.5]);
  expect(parcels.commits).toHaveLength(1);
});
