import { GridsUnavailableError, registerFirstLoadableGrid } from './grids';
import init, {
  compute_traverse,
  courses_between_points,
  courses_from_cogo_fields,
  intersect_loci,
  metres_per_projected_unit,
  missing_grids_at,
  read_description,
  register_grid,
  transform_coordinates,
  transform_coordinates_without_ballpark,
  write_description,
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

async function convertPreferringGrids(
  from: string,
  to: string,
  flat: Float64Array,
  missingGrids: () => string[],
): Promise<Float64Array> {
  try {
    return transform_coordinates_without_ballpark(from, to, flat);
  } catch (withoutBallpark) {
    const missing = missingGrids();
    if (missing.length === 0) {
      return transform_coordinates(from, to, flat);
    }
    await registerFirstLoadableGrid(missing, withoutBallpark);
    return transform_coordinates_without_ballpark(from, to, flat);
  }
}

export async function coordinatesToLonLat(crs: string, flat: Float64Array): Promise<Float64Array> {
  await projicioReady();
  return convertPreferringGrids(crs, 'EPSG:4326', flat, () => missing_grids_at(crs, flat));
}

export async function metresPerProjectedUnit(crs: string): Promise<number | undefined> {
  await projicioReady();
  return metres_per_projected_unit(crs);
}

export async function firstKnownCrs(candidates: string[]): Promise<string | null> {
  await projicioReady();
  for (const candidate of candidates) {
    try {
      transform_coordinates(candidate, 'EPSG:4326', new Float64Array());
      return candidate;
    } catch {
      // projicio throws for a system it does not know
    }
  }
  return null;
}

export async function coordinatesFromLonLat(
  crs: string,
  flat: Float64Array,
): Promise<Float64Array> {
  await projicioReady();
  return convertPreferringGrids('EPSG:4326', crs, flat, () =>
    missing_grids_at(crs, transform_coordinates('EPSG:4326', crs, flat)),
  );
}

export interface CurveElements {
  radius?: string;
  centralAngle?: string;
  arc?: string;
  chord?: string;
  tangent?: string;
  degreeOfCurve?: { definition: 'arc' | 'chord'; angle: string };
}

export type TraverseCourse =
  | { type: 'line'; direction: string; distance: string }
  | { type: 'tangentCurve'; turn: 'left' | 'right'; elements: CurveElements }
  | {
      type: 'curve';
      turn: 'left' | 'right';
      elements: CurveElements;
      chordDirection: string;
    };

export type GroundDistances =
  | { type: 'projectFactor'; factor: number }
  | { type: 'heights'; aboveGeoid: number; geoid: number; unit: string };

export interface SurveySettings {
  crs: string;
  unit: string;
  azimuthsFrom: 'north' | 'south';
  packedAngles: boolean;
  rotation?: string;
  groundDistances?: GroundDistances;
}

export interface TraverseInput {
  settings: SurveySettings;
  start: [number, number];
  courses: TraverseCourse[];
  adjustment?: 'compass' | 'transit';
}

export interface CogoLine {
  // projicio measures these lengths in the CRS's unit
  direction: number;
  distance: number | null;
  radius: number | null;
  arcLength: number | null;
}

export interface TraverseResult {
  // projicio returns points in the CRS's units and the rest in the input's unit
  points: [number, number][];
  drawnLine: [number, number][];
  courses: (CogoLine & { scale: number; drawnEnd: number })[];
  rotationDegrees: number;
  startFactors: { gridScale: number; elevation: number; convergenceDegrees: number } | null;
  misclosure: { easting: number; northing: number; length: number; direction: string | null };
  closureRatio: number | null;
  perimeter: number;
  closes: boolean;
  area: { squareUnits: number; acres: number; squareMetres: number } | { noAreaBecause: string };
}

export async function computeTraverse(input: TraverseInput): Promise<TraverseResult> {
  await projicioReady();
  return JSON.parse(compute_traverse(JSON.stringify(input)));
}

export type DescriptionClause = { text: string } & (
  | { reading: 'introduction' | 'tieCourse' | 'listHeading' | 'remark' }
  | { reading: 'course'; course: TraverseCourse }
  | { reading: 'unread'; reason: string }
);

export async function readDescription(text: string, unit: string): Promise<DescriptionClause[]> {
  await projicioReady();
  return JSON.parse(read_description(JSON.stringify({ text, unit })));
}

export async function writeDescription(input: TraverseInput): Promise<string> {
  await projicioReady();
  return write_description(JSON.stringify(input));
}

export async function coursesFromCogoFields(
  crs: string,
  unit: string,
  lines: (CogoLine & { radius2: number | null })[],
): Promise<TraverseCourse[]> {
  await projicioReady();
  return JSON.parse(courses_from_cogo_fields(JSON.stringify({ crs, unit, lines })));
}

export async function coursesBetweenPoints(
  crs: string,
  unit: string,
  points: [number, number][],
): Promise<TraverseCourse[]> {
  await projicioReady();
  return JSON.parse(courses_between_points(JSON.stringify({ crs, unit, points })));
}

export type Locus =
  | { type: 'line'; through: [number, number]; direction: string }
  | { type: 'circle'; center: [number, number]; radius: string };

export async function intersectLoci(
  settings: SurveySettings,
  first: Locus,
  second: Locus,
): Promise<[number, number][]> {
  await projicioReady();
  return JSON.parse(intersect_loci(JSON.stringify({ settings, first, second })));
}

async function toLonLat(projectionWkt: string, flat: Float64Array): Promise<Float64Array> {
  try {
    return await coordinatesToLonLat(projectionWkt, flat);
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
