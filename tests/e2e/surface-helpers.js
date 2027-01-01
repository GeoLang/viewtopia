import { openTool } from './panel-helpers';

const sample = (longitude, latitude, lead) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [longitude, latitude] },
  properties: { lead },
});

export const SOIL = {
  type: 'FeatureCollection',
  features: [
    ...Array.from({ length: 60 }, (_, index) => {
      const [east, north] = [(index * 37) % 60, (index * 23) % 59];
      return sample(7.6 + east / 1000, 46.6 + north / 1000, 50 + 0.02 * (east - 30) ** 2 - 0.3 * north + ((index * index) % 7));
    }),
    sample(7.62, 46.62, 'below 5'),
  ],
};

export async function chooseSamples(page, layer) {
  await openTool(page, 'Analysis', 'Surface from points');
  const panel = page.getByTestId('surface-panel');
  await panel.getByRole('combobox', { name: 'Layer with points' }).click();
  await page.getByRole('option', { name: layer }).click();
  await panel.getByRole('combobox', { name: 'Column with the values' }).click();
  await page.getByRole('option', { name: 'lead' }).click();
  return panel;
}
