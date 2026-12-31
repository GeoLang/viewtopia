import { readFileSync } from 'node:fs';
import { test, expect } from './console-guard';
import { platformAuthHeaders } from '../../scripts/platform-token.mjs';

const WRITTEN = JSON.parse(
  readFileSync(new URL('../../src/features/rasterTools/browser/browserRasterOps.json', import.meta.url), 'utf8'),
);

test('the raster tools of the browser have the settings of the server', async ({ request }) => {
  const response = await request.get('/tiles/v1/raster-ops', { headers: platformAuthHeaders({ role: 'viewer', sub: 'raster-ops' }) });
  expect(response.status()).toBe(200);
  const { ops } = await response.json();
  const kinds = WRITTEN.map(({ kind }) => kind);
  expect(WRITTEN).toEqual(ops.filter(({ kind }) => kinds.includes(kind)));
});
