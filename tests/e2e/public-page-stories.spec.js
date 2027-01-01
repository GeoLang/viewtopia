import { allowConsoleError, test, expect } from './console-guard';
import { serveEmptyServices } from './terrain-heights';

const file = (digit, name) => ({
  id: `${digit}0000000-0000-4000-8000-000000000000`, name, description: '', credit: '', licence: '',
  source: { kind: 'file', file_id: `${digit}1111111-1111-4111-8111-111111111111`, format: 'csv' },
});
const [trees, benches, removed, far] = [file('a', 'Trees'), file('b', 'Benches'), file('c', 'Removed file'), file('d', 'Lighthouse')];
const camera = (lng, lat) => ({ lng, lat, height: 20000, heading: 0, pitch: -90, roll: 0 });
const step = (digit, title, lng, entries) => ({
  id: `${digit}0000000-0000-4000-8000-000000000000`, title, text: `About **${title}**`, renderer: 'maplibre', camera: camera(lng, 50), entries: entries.map(({ id }) => id),
});
const PAGE = {
  organisation: 'City of Harbour', title: 'Harbour twin', introduction: 'Plans of the harbour.',
  start: { renderer: 'maplibre', basemap: 'dark', camera: camera(10, 50), entries: [] },
  catalogue: [trees, benches, removed, far],
  stories: [{
    id: 'f0000000-0000-4000-8000-000000000000', title: 'The new quay',
    steps: [step('1', 'The park', 11, [trees]), step('2', 'The square', 12, [benches, removed]), step('3', 'The sea', 13, [trees, far])],
  }],
};

async function openPage(page, path) {
  allowConsoleError(page, /Failed to load resource.*404/);
  await serveEmptyServices(page);
  await page.route('**/api/v1/twin-pages/harbour', (route) => route.fulfill({ json: PAGE }));
  await page.route('**/api/v1/twin-pages/harbour/files/*', (route) => {
    if (route.request().url().includes(removed.source.file_id)) return route.fulfill({ status: 404, body: 'file not found' });
    const longitude = route.request().url().includes(far.source.file_id) ? 40 : 11;
    return route.fulfill({ contentType: 'text/csv', body: `kind,longitude,latitude\na,${longitude},50\n` });
  });
  await page.goto(path);
  await page.waitForFunction(() => window.__viewtopiaMap?.isStyleLoaded(), null, { timeout: 60000 });
}

const drawnLayers = (page) =>
  page.evaluate(() => window.__viewtopiaMap.getStyle().layers.filter(({ source, type }) => type === 'circle' && source.startsWith('agent-layer-')).length);
const longitude = (page) => page.evaluate(() => Math.round(window.__viewtopiaMap.getCenter().lng * 100) / 100);

test('a visitor plays a story to its end and back', async ({ page }) => {
  await openPage(page, '/twin/harbour');
  const catalogue = page.getByRole('complementary', { name: 'Catalogue' });
  const rows = page.locator('[data-map-card]').getByTestId('agent-layer-row');
  const isOn = (name) => rows.getByRole('switch', { name: `Show ${name}` });

  await catalogue.getByRole('button', { name: 'The new quay' }).click();
  const story = page.getByRole('complementary', { name: 'Story' });
  await expect(story.getByText('The new quay, step 1 of 3')).toBeVisible();
  await expect(story.getByRole('heading', { name: 'The park' })).toBeVisible();
  await expect(story.getByRole('button', { name: 'Back' })).toBeDisabled();
  await expect(isOn('Trees')).toBeChecked();
  await expect.poll(() => longitude(page)).toBe(11);

  await story.getByRole('button', { name: 'Next' }).click();
  await expect(story.getByTestId('step-problems')).toContainText('Removed file: The file could not be read (HTTP 404).');
  await expect(isOn('Benches')).toBeChecked();
  await expect(isOn('Trees')).not.toBeChecked();
  await expect.poll(() => drawnLayers(page)).toBe(1);

  await story.getByRole('button', { name: 'Next' }).click();
  await expect(isOn('Lighthouse')).toBeChecked();
  await expect(isOn('Trees')).toBeChecked();
  await expect(isOn('Benches')).not.toBeChecked();
  await expect(story.getByTestId('step-problems')).toHaveCount(0);
  await expect(story.getByRole('button', { name: 'Next' })).toBeDisabled();
  await expect.poll(() => drawnLayers(page)).toBe(2);
  await expect.poll(() => longitude(page)).toBe(13);

  await story.getByRole('button', { name: 'Back' }).click();
  await story.getByRole('button', { name: 'Back' }).click();
  await expect(story.getByText('The new quay, step 1 of 3')).toBeVisible();
  await expect(isOn('Lighthouse')).not.toBeChecked();
  await expect.poll(() => longitude(page)).toBe(11);

  await story.getByRole('button', { name: 'Close the story' }).click();
  await expect(catalogue.getByLabel('Search the catalogue')).toBeVisible();
  await expect(rows).toHaveCount(3);
});

test('a story on a phone, embedded', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  await openPage(page, '/twin/harbour?embed=1');
  await page.getByRole('button', { name: 'The new quay' }).click();
  const story = page.getByRole('complementary', { name: 'Story' });
  await story.getByRole('button', { name: 'Next' }).click();
  await expect(story.getByRole('heading', { name: 'The square' })).toBeInViewport();
  await expect(story.getByRole('button', { name: 'Next' })).toBeInViewport();
  await expect.poll(() => longitude(page)).toBe(12);
});
