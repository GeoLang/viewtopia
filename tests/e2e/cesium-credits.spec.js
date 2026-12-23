import { test, expect } from './console-guard';
import { openApp } from './panel-helpers';

test('the Cesium globe shows the credit of its basemap', async ({ page }) => {
  await openApp(page);
  const setBasemap = (basemap) =>
    page.evaluate(async (basemap) => {
      const { useAppStore } = await import('/src/store/app.ts');
      useAppStore.setState({ basemap });
    }, basemap);
  const credits = page.locator('#cesium-container .cesium-widget-credits');

  await setBasemap('osm');
  await expect(credits.getByText('© OpenStreetMap')).toBeInViewport({ ratio: 1, timeout: 30000 });
  await setBasemap('satellite');
  await expect(credits.getByText('© Esri')).toBeInViewport({ ratio: 1, timeout: 30000 });
  await expect(credits.getByText('© OpenStreetMap')).toHaveCount(0);
});
