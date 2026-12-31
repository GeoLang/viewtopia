import { defineConfig } from '@playwright/test';

// E2E for the FULL platform stack (docker-compose.platform.yml), NOT the dev server.
// Bring the stack up first:
//   docker compose -f docker-compose.platform.yml --env-file .env.platform up -d
// then:
//   npm run test:e2e:platform
//
// Unlike playwright.config.js (which starts `vite`), this config has NO webServer:
// it asserts the real nginx-served SPA + live backends on :5174.
export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: [
    'golden-path.spec.js',
    'browser-raster-ops.spec.js',
    'login-lockout.spec.js',
    'agent-tool-run.spec.js',
    'live-session.spec.js',
    'realestate-smoke.spec.js',
    'dataset-editing.spec.js',
    'collecta-publish.spec.js',
    'map-comment-pins.spec.js',
    'project-map-state.spec.js',
    'project-datasets.spec.js',
    'survey-parcels.spec.js',
    'tileset-import.spec.js',
    'assets-rows.spec.js',
    'model-clashes.spec.js',
    'model-issues.spec.js',
    'model-changes.spec.js',
    'model-combined.spec.js',
    'model-share-link.spec.js',
    'model-dgn.spec.js',
    'model-navisworks.spec.js',
    'model-revit.spec.js',
    'construction-cut-and-fill.spec.js',
    'digital-twin.spec.js',
    'digital-twin-3d.spec.js',
    'digital-twin-scenario.spec.js',
  ],
  timeout: 30000,
  // pages that start slowly on a busy CI runner join a live map after 3 to 8 seconds
  expect: { timeout: 20000 },
  use: {
    baseURL: 'http://localhost:5174',
    headless: true,
  },
});
