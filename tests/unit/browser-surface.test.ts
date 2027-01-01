// @vitest-environment node
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/overlay/wasm/projicio_wasm', async (original) =>
  (await import('./local-raster-setup')).projicioWasm(original as never),
);

import { readWindow } from '../../src/features/localRasters/cellReader';
import { openTiff } from '../../src/features/localRasters/rasterFile';
import { initSync as initTerrano } from '../../src/features/rasterTools/browser/terrano-wasm/terrano_wasm';
import type { ToolRaster } from '../../src/features/rasterTools/browser/computeTool';
import type { SurfaceMethod, SurfaceRequest } from '../../src/features/rasterTools/rasterOps';
import { limitsText, mostCells, OverBrowserLimit, partCount } from '../../src/features/surfaces/browser/browserLimits';
import { computeSurfaceChecks, computeSurfacePart, joinSurface } from '../../src/features/surfaces/browser/computeSurface';
import { initSync as initSurfaces } from '../../src/features/surfaces/browser/surfaces-wasm/nubis_surfaces_wasm';
import { stubFileReader } from './local-raster-setup';

beforeAll(() => {
  stubFileReader();
  initTerrano({ module: readFileSync('src/features/rasterTools/browser/terrano-wasm/terrano_wasm_bg.wasm') });
  initSurfaces({ module: readFileSync('src/features/surfaces/browser/surfaces-wasm/nubis_surfaces_wasm_bg.wasm') });
});

const POINTS = Array.from({ length: 60 }, (_, index): SurfaceRequest['points'][number] => {
  const [east, north] = [(index * 37) % 60, (index * 23) % 59];
  return [9 + east / 1000, 47 + north / 1000, 50 + 0.02 * (east - 30) ** 2 - 0.3 * north + ((index * index) % 7)];
});

const request = (method: SurfaceMethod, more: Partial<SurfaceRequest> = {}): SurfaceRequest => ({
  points: POINTS,
  method,
  name: method,
  ...more,
});

async function computeSurface(body: SurfaceRequest, count = 1): Promise<ToolRaster> {
  const share = { request: body, count };
  const parts = await Promise.all(Array.from({ length: count }, (_, part) => computeSurfacePart({ ...share, part })));
  return joinSurface({ parts, checks: await computeSurfaceChecks(share) });
}

const refusalOf = (body: SurfaceRequest): Promise<OverBrowserLimit> =>
  computeSurface(body).then(
    () => Promise.reject(new Error('it was not refused')),
    (failure) => failure,
  );

// tiletopia with nubis 681fed4 wrote these on a server, a quarter, a half and three quarters along the diagonal
const NATIVE: [SurfaceMethod, { size: number[]; cells: number[]; typicalError: number; model?: string }][] = [
  ['kriging', { size: [346, 497], cells: [43.7396851, 44.628479, 52.6353073], typicalError: 2.04391507661, model: 'spherical' }],
  ['kriging_variance', { size: [346, 497], cells: [6.63387489, 7.72779894, 9.22162724], typicalError: 2.04391507661, model: 'spherical' }],
  ['inverse_distance', { size: [346, 497], cells: [42.3930588, 45.1001549, 53.3197823], typicalError: 3.31298442803 }],
  ['spline', { size: [346, 497], cells: [43.860321, 45.3819237, 52.3983536], typicalError: 2.18998438953 }],
];

describe('a surface computed in the browser', () => {
  it.each(NATIVE)('has the cells of %s that tiletopia computes', async (method, expected) => {
    const { geotiff, summary } = await computeSurface(request(method));
    const file = await openTiff(new Blob(geotiff));
    const [level] = file.levels;
    const { width, height } = level;
    const cells = await readWindow(file, level, 0, { left: 0, top: 0, width, height });
    expect([width, height]).toEqual(expected.size);
    expected.cells.forEach((value, index) => {
      const cell = cells[Math.floor((height * (index + 1)) / 4) * width + Math.floor((width * (index + 1)) / 4)];
      expect(Math.abs(cell - value)).toBeLessThan(1e-4);
    });
    if (summary.kind !== 'values' || !summary.surface) throw new Error('no summary');
    expect(summary.surface.leave_one_out.root_mean_square_error).toBeCloseTo(expected.typicalError, 9);
    expect(summary.surface.variogram?.model).toBe(expected.model);
  });

  it.each(['kriging', 'kriging_variance', 'inverse_distance'] as const)('has the bytes of one worker for %s in parts', async (method) => {
    const body = request(method, { cell_size: 40 });
    const whole = await computeSurface(body);
    const inParts = await computeSurface(body, 7);
    expect(Buffer.concat(inParts.geotiff).equals(Buffer.concat(whole.geotiff))).toBe(true);
    expect(inParts.summary).toEqual(whole.summary);
  });

  it('may have more cells when more workers share it, except for the spline', () => {
    expect(mostCells('kriging', 2000, 8)).toBe(8 * mostCells('kriging', 2000, 1));
    expect(partCount('kriging', 8)).toBe(8);
    expect(partCount('spline', 8)).toBe(1);
  });

  it('averages points at the same place', async () => {
    const [longitude, latitude, value] = POINTS[0];
    const { summary } = await computeSurface(
      request('spline', { points: [...POINTS, [longitude, latitude, value + 2]], cell_size: 100 }),
    );
    expect(summary).toMatchObject({ surface: { points: 60, averaged_points: 1 } });
  });

  it('is refused with the reason of nubis', async () => {
    const refusal = await refusalOf(request('kriging', { points: POINTS.slice(0, 9) }));
    expect(refusal).not.toBeInstanceOf(OverBrowserLimit);
    expect(refusal.message).toContain('needs at least 10 points');
  });

  it('has a limit on its cells, and the finest cell size fits', async () => {
    const refusal = await refusalOf(request('inverse_distance', { cell_size: 0.5 }));
    expect(refusal).toBeInstanceOf(OverBrowserLimit);
    expect(refusal.message).toMatch(/million cells takes too long\. The finest cell size that fits is .* in the browser\.$/);
    expect(refusal.finestCellSize).toBeGreaterThan(0.5);
  });

  it('has a limit on its points', async () => {
    const points = Array.from({ length: 1501 }, (_, index): SurfaceRequest['points'][number] => [9 + index / 1e5, 47, index]);
    const refusal = await refusalOf(request('kriging_variance', { points }));
    expect(refusal).toBeInstanceOf(OverBrowserLimit);
    expect(refusal.message).toBe('The layer has 1,501 points, and the browser computes this method from up to 1,500.');
    expect(limitsText('kriging_variance')).toBe('For 10 to 1,500 points, or up to 2,000 on the server.');
  });

  it.each([
    ['kriging', 2000],
    ['kriging_variance', 1500],
    ['inverse_distance', 10_000],
    ['spline', 10_000],
  ] as const)('fits the default 500 x 500 cells for the most points of %s', (method, points) => {
    expect(mostCells(method, points, 1)).toBeGreaterThan(500 * 500);
  });
});
