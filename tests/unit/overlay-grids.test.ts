/**
 * Runs the real vendored projicio wasm module (initSync over the file bytes), so
 * missing_grids_at and register_grid are the ones the app ships. Only fetch is faked.
 *
 * Grid registration lasts for the life of the wasm instance and a name can be
 * registered once, so every test uses grid names of its own.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GridsUnavailableError } from '../../src/overlay/grids';
import { georeferenceOverlay, type OverlaySource } from '../../src/overlay/importOverlay';
import { cornersToLonLat } from '../../src/overlay/projicio';
import { initSync, registered_grids } from '../../src/overlay/wasm/projicio_wasm';
import { syntheticNtv2 } from './stubs/syntheticNtv2';

beforeAll(() => {
  const wasmPath = join(process.cwd(), 'src/overlay/wasm/projicio_wasm_bg.wasm');
  initSync({ module: readFileSync(wasmPath) });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const NAD27_PRJ =
  'GEOGCS["NAD27",DATUM["North_American_Datum_1927",SPHEROID["Clarke 1866",6378206.4,294.9786982138982,AUTHORITY["EPSG","7008"]],AUTHORITY["EPSG","6267"]],PRIMEM["Greenwich",0,AUTHORITY["EPSG","8901"]],UNIT["degree",0.0174532925199433,AUTHORITY["EPSG","9122"]],AUTHORITY["EPSG","4267"]]';

async function rejection(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise;
  } catch (err) {
    if (err instanceof Error) {
      return err;
    }
    throw new Error(`expected an Error, got ${String(err)}`);
  }
  throw new Error('expected a rejection');
}

function serveGrids(available: Record<string, Uint8Array>) {
  const calls: string[] = [];
  const fetchGrid = vi.fn(async (url: RequestInfo | URL) => {
    const name = String(url).replace('/grids/', '');
    calls.push(name);
    const bytes = available[name];
    if (!bytes) {
      return new Response(null, { status: 404 });
    }
    return new Response(bytes, { status: 200 });
  });
  vi.stubGlobal('fetch', fetchGrid);
  return { fetchGrid, calls };
}

describe('cornersToLonLat with a datum shift grid', () => {
  it('converts a NAD27 .prj with no grid and fetches none', async () => {
    const { fetchGrid } = serveGrids({});

    const corners = await cornersToLonLat(
      [
        [-100, 35],
        [-99, 35],
        [-99, 34],
        [-100, 34],
      ],
      NAD27_PRJ,
    );

    expect(fetchGrid).not.toHaveBeenCalled();
    // PROJ_DATA=<directory holding only proj.db and proj.ini> cs2cs -d 12 EPSG:4267 EPSG:4326 <<< $'35 -100\n34 -99'
    // prints 35.000081670799 -100.000388755243 and 34.000107176338 -99.000354764184
    expect(corners[0][0]).toBeCloseTo(-100.000388755243, 8);
    expect(corners[0][1]).toBeCloseTo(35.000081670799, 8);
    expect(corners[2][0]).toBeCloseTo(-99.000354764184, 8);
    expect(corners[2][1]).toBeCloseTo(34.000107176338, 8);
  });

  it('fetches the grid a +nadgrids definition needs and applies its shift', async () => {
    // 20N to 50N and 60W to 130W, shifting every point 1 arc second north and 2 arc seconds west
    const grid = syntheticNtv2(20, 50, 60, 130, 10, 1, 2);
    const { calls } = serveGrids({ 'corners-shift.gsb': grid });

    const corners = await cornersToLonLat(
      [
        [-100, 35],
        [-99, 35],
        [-99, 34],
        [-100, 34],
      ],
      '+proj=longlat +ellps=clrk66 +nadgrids=corners-shift.gsb',
    );

    expect(calls).toEqual(['corners-shift.gsb']);
    expect(registered_grids()).toContain('corners-shift.gsb');
    // PROJ_DATA=<proj.db and this grid as corners-shift.gsb> cs2cs -d 12 +proj=longlat +ellps=clrk66
    // +nadgrids=@corners-shift.gsb +to EPSG:4326 <<< $'-100 35\n-99 34'
    // prints 35.000277777788 -100.000555555577 and 34.000277777788 -99.000555555577
    expect(corners[0][0]).toBeCloseTo(-100.000555555577, 9);
    expect(corners[0][1]).toBeCloseTo(35.000277777788, 9);
    expect(corners[2][0]).toBeCloseTo(-99.000555555577, 9);
    expect(corners[2][1]).toBeCloseTo(34.000277777788, 9);
  });
});

const NAD27_76_PRJ =
  'GEOGCS["GCS_NAD_1927_Definition_1976",DATUM["D_NAD_1927_Definition_1976",SPHEROID["Clarke_1866",6378206.4,294.978698213898]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]';

const NAD27_CGQ77_PRJ =
  'GEOGCS["NAD27(CGQ77)",DATUM["North_American_Datum_1927_CGQ77",SPHEROID["Clarke 1866",6378206.4,294.978698213898,AUTHORITY["EPSG","7008"]],AUTHORITY["EPSG","6609"]],PRIMEM["Greenwich",0,AUTHORITY["EPSG","8901"]],UNIT["degree",0.0174532925199433,AUTHORITY["EPSG","9122"]],AUTHORITY["EPSG","4609"]]';

function tenPixelSquare(name: string): OverlaySource {
  return {
    name,
    dataUrl: 'data:image/png;base64,',
    element: document.createElement('canvas'),
    width: 10,
    height: 10,
  };
}

describe('georeferenceOverlay where only a grid operation beats ballpark', () => {
  it('fetches the grid for a NAD27(76) .prj in Ontario and applies its shift', async () => {
    // 40N to 50N and 75W to 85W, shifting every point 2 arc seconds north and 3 arc seconds west
    const grid = syntheticNtv2(40, 50, 75, 85, 1, 2, 3);
    const { calls } = serveGrids({ 'MAY76V20.gsb': grid });

    const placement = await georeferenceOverlay(
      tenPixelSquare('toronto.png'),
      '0.001\n0\n0\n-0.001\n-79.3805\n43.6505\n',
      NAD27_76_PRJ,
    );

    expect(calls).toEqual(['ca_nrc_MAY76V20.tif', 'MAY76V20.gsb']);
    // PROJ_DATA=<proj.db, proj.ini and this grid as MAY76V20.gsb> cs2cs -d 12 EPSG:4608 EPSG:4326
    // <<< $'43.651 -79.381\n43.641 -79.371' prints 43.651555555577 -79.381833333313 and
    // 43.641555555577 -79.371833333313, and the ballpark operation prints its input
    const [topLeft, , bottomRight] = placement.corners;
    expect(topLeft[0]).toBeCloseTo(-79.381833333313, 9);
    expect(topLeft[1]).toBeCloseTo(43.651555555577, 9);
    expect(bottomRight[0]).toBeCloseTo(-79.371833333313, 9);
    expect(bottomRight[1]).toBeCloseTo(43.641555555577, 9);
  });

  it('refuses to place a NAD27(CGQ77) .prj in Quebec when its grid is not served', async () => {
    const { calls } = serveGrids({});

    const failure = await rejection(
      georeferenceOverlay(
        tenPixelSquare('montreal.png'),
        '0.001\n0\n0\n-0.001\n-73.5695\n45.5005\n',
        NAD27_CGQ77_PRJ,
      ),
    );

    expect(failure).toBeInstanceOf(GridsUnavailableError);
    expect(calls).toEqual(['ca_que_mern_cq77na83.tif', 'cq77na83.gsb']);
  });
});
