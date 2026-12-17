import { GridsUnavailableError, registerFirstLoadableGrid } from './grids';
import init, {
  missing_grids_at,
  register_grid,
  transform_coordinates,
  transform_coordinates_without_ballpark,
} from './wasm/projicio_wasm';
import type { Corners } from './georeference';

/**
 * Projections backed by projicio compiled to WASM (src/overlay/wasm/), the
 * same CRS engine the platform runs server-side. The module initializes on
 * first use with the bundled .wasm URL; tests use initSync over the file
 * bytes.
 */

let ready: Promise<unknown> | null = null;

async function projicioReady(): Promise<void> {
  ready ??= init({ module_or_path: new URL('./wasm/projicio_wasm_bg.wasm', import.meta.url) });
  await ready;
}

/** Register a user supplied datum grid under its filename. */
export async function registerDroppedGrid(name: string, bytes: Uint8Array): Promise<void> {
  await projicioReady();
  register_grid(name, bytes);
}

async function toLonLatPreferringGrids(
  projectionWkt: string,
  flat: Float64Array,
): Promise<Float64Array> {
  try {
    return transform_coordinates_without_ballpark(projectionWkt, 'EPSG:4326', flat);
  } catch (withoutBallpark) {
    const missing = missing_grids_at(projectionWkt, flat);
    if (missing.length === 0) {
      return transform_coordinates(projectionWkt, 'EPSG:4326', flat);
    }
    await registerFirstLoadableGrid(missing, withoutBallpark);
    return transform_coordinates_without_ballpark(projectionWkt, 'EPSG:4326', flat);
  }
}

export async function coordinatesToLonLat(crs: string, flat: Float64Array): Promise<Float64Array> {
  await projicioReady();
  return toLonLatPreferringGrids(crs, flat);
}

async function toLonLat(projectionWkt: string, flat: Float64Array): Promise<Float64Array> {
  try {
    return await toLonLatPreferringGrids(projectionWkt, flat);
  } catch (err) {
    if (err instanceof GridsUnavailableError) {
      throw err;
    }
    throw new Error(
      `could not convert the corners from the .prj coordinate system to lon/lat: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

/** Corners through the .prj's coordinate system into lon/lat. */
export async function cornersToLonLat(
  corners: Corners,
  projectionWkt: string | null,
): Promise<Corners> {
  if (!projectionWkt) {
    for (const [x, y] of corners) {
      if (Math.abs(x) > 180 || Math.abs(y) > 90) {
        throw new Error(
          'world file coordinates are not lon/lat, include the .prj sidecar naming their coordinate system',
        );
      }
    }
    return corners;
  }
  await projicioReady();
  const flat = await toLonLat(projectionWkt, new Float64Array(corners.flat()));
  return [
    [flat[0], flat[1]],
    [flat[2], flat[3]],
    [flat[4], flat[5]],
    [flat[6], flat[7]],
  ];
}

export interface UtmPosition {
  zone: number;
  hemisphere: 'N' | 'S';
  easting: number;
  northing: number;
}

const UTM_SOUTH_LIMIT = -80;
const UTM_NORTH_LIMIT = 84;

function utmZone(longitude: number, latitude: number): number {
  // zone 32 is wider in southern Norway, and Svalbard has only the odd zones 31 to 37
  if (latitude >= 56 && latitude < 64 && longitude >= 3 && longitude < 12) return 32;
  if (latitude >= 72 && longitude >= 0 && longitude < 42) {
    if (longitude < 9) return 31;
    if (longitude < 21) return 33;
    return longitude < 33 ? 35 : 37;
  }
  return Math.floor((longitude + 180) / 6) + 1;
}

/** WGS84 longitude and latitude in UTM metres, null where UTM has no zone. */
export async function lonLatToUtm(
  longitude: number,
  latitude: number,
): Promise<UtmPosition | null> {
  if (!(latitude >= UTM_SOUTH_LIMIT && latitude <= UTM_NORTH_LIMIT)) return null;
  const wrapped = ((((longitude + 180) % 360) + 360) % 360) - 180;
  const zone = utmZone(wrapped, latitude);
  const hemisphere = latitude >= 0 ? 'N' : 'S';
  const epsgCode = (hemisphere === 'N' ? 32600 : 32700) + zone;
  await projicioReady();
  const [easting, northing] = transform_coordinates(
    'EPSG:4326',
    `EPSG:${epsgCode}`,
    new Float64Array([wrapped, latitude]),
  );
  return { zone, hemisphere, easting, northing };
}
