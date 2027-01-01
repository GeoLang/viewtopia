import { expect } from '@playwright/test';

export const sldFixture = (name) => new URL(`../fixtures/sld/${name}`, import.meta.url).pathname;

const square = (west, type) => ({
  type: 'Feature',
  properties: { type },
  geometry: {
    type: 'Polygon',
    coordinates: [[[west, 46], [west + 0.01, 46], [west + 0.01, 46.01], [west, 46.01], [west, 46]]],
  },
});

export const LAND_USE = { type: 'FeatureCollection', features: [square(7, 'forest'), square(7.02, 'water')] };
export const LAND_USE_COLOURS = ['rgba(27,120,55,1)', 'rgba(33,102,172,1)'];

export async function importSld(page, path) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('symbology-import-sld').click();
  await (await chooser).setFiles(path);
}

export async function expectDrawnFills(page, colours) {
  const drawnFills = () =>
    page.evaluate(() => {
      const fills = window.__viewtopiaMap
        .queryRenderedFeatures()
        .filter(({ layer }) => layer.id.startsWith('agent-layer-') && layer.type === 'fill');
      return [...new Set(fills.map(({ layer }) => String(layer.paint['fill-color'])))].sort();
    });
  await expect.poll(drawnFills).toEqual(colours);
}
