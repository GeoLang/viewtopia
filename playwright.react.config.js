import { defineConfig } from '@playwright/test';

// Smoke test for the React front-end (index.html, the default since the Track 2
// cutover). Boots a Vite dev server on its own port (5175) so it can run
// alongside a platform stack on 5174. Verifies the app actually mounts and
// renders without runtime errors — the gap that build + tsc cannot catch.
//
//   npm run test:e2e:react
export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: [
    'react-smoke.spec.js',
    'panels-smoke.spec.js',
    'phone-panels.spec.js',
    'locked-tools.spec.js',
    'agent-layers.spec.js',
    'layer-controls.spec.js',
    'tools-across-renderers.spec.js',
    'default-boot.spec.js',
    'embed-messaging.spec.js',
    'overlay-import.spec.js',
    'backend-absent.spec.js',
    'chat-mode.spec.js',
    'chat-actions-data.spec.js',
    'chat-actions-tabs.spec.js',
    'chat-replay-persistence.spec.js',
    'chat-list-then-act.spec.js',
    'chat-actions-scene.spec.js',
    'chat-actions-terrain.spec.js',
    'split-pane-tabs.spec.js',
    'dictation.spec.js',
    'flythrough-credit.spec.js',
    'map-export.spec.js',
    'no-webgl-notice.spec.js',
    'cesium-credits.spec.js',
    'survey-parcel-update.spec.js',
    'raster-tools.spec.js',
    'line-networks.spec.js',
    'raster-values.spec.js',
    'surfaces.spec.js',
    'satellite-images.spec.js',
    'lidar.spec.js',
    'cuts-and-classes.spec.js',
    'roads.spec.js',
    'raw-scenes.spec.js',
    'geodatabase.spec.js',
    'gis-project.spec.js',
    'sld-import.spec.js',
    'walk-on-globe.spec.js',
    'statistics-offices.spec.js',
    'layer-order.spec.js',
    'catalogue-servers.spec.js',
    'local-rasters.spec.js',
    'browser-raster-tools.spec.js',
    'clipping-box.spec.js',
    'service-layers.spec.js',
    'underground-view.spec.js',
    'still-globe.spec.js',
    'csv-areas.spec.js',
    'live-feeds.spec.js',
    'project-catalogue.spec.js',
    'public-page.spec.js',
    'public-page-files.spec.js',
    'public-page-stories.spec.js',
    'public-page-portals.spec.js',
    'terrain-without-server.spec.js',
    'local-ifc.spec.js',
    'local-ifc-issues.spec.js',
    'local-ifc-changes.spec.js',
    'local-scans.spec.js',
  ],
  // cesium on swiftshader runs the heaviest tests here at 40-44s on a loaded
  // box, and the specs' own 30-60s waits only report anything under a larger
  // total. same budget as the other two swiftshader configs.
  timeout: 120000,
  // one worker on CI: two concurrent Cesium tabs on swiftshader starve the
  // runner's cores until clicks and evaluate never dispatch
  workers: process.env.CI ? 1 : undefined,
  use: {
    baseURL: 'http://localhost:5175',
    headless: true,
    // Software GL so Cesium gets a real WebGL context headless — without it the
    // viewer is absent and renderer tests can only assert a no-viewer branch.
    launchOptions: {
      args: [
        '--use-gl=swiftshader',
        '--enable-unsafe-swiftshader',
        // the dictation spec reads a microphone, chromium's fake one
        '--use-fake-device-for-media-stream',
        '--use-fake-ui-for-media-stream',
        // the basemap hosts are served from disk (see local-basemap.js), and chromium
        // resolves them unreliably here. Anything that slips past a stub fails outright
        // instead of flaking or quietly reaching the real service.
        '--host-resolver-rules=MAP tiles.openfreemap.org ~NOTFOUND, MAP basemaps.cartocdn.com ~NOTFOUND, MAP tile.openstreetmap.org ~NOTFOUND, MAP server.arcgisonline.com ~NOTFOUND',
      ],
    },
  },
  webServer: {
    command: 'npx vite --port 5175 --strictPort',
    port: 5175,
    reuseExistingServer: true,
    timeout: 120000,
  },
});
