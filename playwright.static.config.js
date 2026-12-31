import { defineConfig } from '@playwright/test';

export const VIEWER_ADDRESS = 'http://localhost:5179/viewtopia/app/';

// serves the output of `pnpm build:static` the way github pages does
export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: ['static-viewer.spec.js'],
  timeout: 240000,
  expect: { timeout: 20000 },
  workers: 2,
  use: {
    baseURL: VIEWER_ADDRESS,
    headless: true,
    launchOptions: {
      args: [
        '--use-gl=swiftshader',
        '--enable-unsafe-swiftshader',
        '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost',
      ],
    },
  },
  webServer: {
    command: 'node tests/e2e/static-file-server.mjs dist-static /viewtopia/app/ 5179',
    url: VIEWER_ADDRESS,
    reuseExistingServer: false,
  },
});
