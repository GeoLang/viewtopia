import {
  computeTraverse,
  coordinatesToLonLat,
  type CurveElements,
  type TraverseCourse,
  type TraverseInput,
  type TraverseResult,
} from '../../overlay/projicio';

export interface CourseRow {
  id: string;
  type: TraverseCourse['type'];
  direction: string;
  distance: string;
  turn: 'left' | 'right';
  radius: string;
  centralAngle: string;
  arc: string;
  chord: string;
  tangent: string;
  degreeOfCurve: string;
  degreeDefinition: 'arc' | 'chord';
}

export interface Deed {
  crs: string;
  unit: string | null;
  varaMetres: string;
  easting: string;
  northing: string;
  azimuthsFrom: TraverseInput['azimuthsFrom'];
  packedAngles: boolean;
  adjustment: NonNullable<TraverseInput['adjustment']> | 'none';
  courses: CourseRow[];
}

export interface PlottedDeed {
  deed: Deed;
  traverse: TraverseResult;
  drawnLine: [number, number][];
}

const TYPED_FIELDS = [
  'direction',
  'distance',
  'radius',
  'centralAngle',
  'arc',
  'chord',
  'tangent',
  'degreeOfCurve',
] as const;

function isBlank(row: CourseRow): boolean {
  return TYPED_FIELDS.every((field) => row[field].trim() === '');
}

function typedCourses(rows: CourseRow[]): CourseRow[] {
  const typedCount = rows.reduce((count, row, index) => (isBlank(row) ? count : index + 1), 0);
  return rows.slice(0, typedCount);
}

function curveElements(row: CourseRow): CurveElements {
  const written = (text: string) => text.trim() || undefined;
  const degreeAngle = written(row.degreeOfCurve);
  return {
    radius: written(row.radius),
    centralAngle: written(row.centralAngle),
    arc: written(row.arc),
    chord: written(row.chord),
    tangent: written(row.tangent),
    degreeOfCurve: degreeAngle
      ? { definition: row.degreeDefinition, angle: degreeAngle }
      : undefined,
  };
}

function traverseCourse(row: CourseRow): TraverseCourse {
  switch (row.type) {
    case 'line':
      return { type: 'line', direction: row.direction, distance: row.distance };
    case 'tangentCurve':
      return { type: 'tangentCurve', turn: row.turn, elements: curveElements(row) };
    case 'curve':
      return {
        type: 'curve',
        turn: row.turn,
        elements: curveElements(row),
        chordDirection: row.direction,
      };
  }
}

function isNumber(text: string): boolean {
  return text.trim() !== '' && Number.isFinite(Number(text));
}

export function missingFromDeed(deed: Deed): string | null {
  if (!deed.unit) return 'Pick the unit the deed is written in.';
  if (deed.unit === 'vara' && !isNumber(deed.varaMetres)) return 'Enter the length of a vara.';
  if (!deed.crs.trim()) return 'Enter a projected CRS.';
  if (!isNumber(deed.easting) || !isNumber(deed.northing)) {
    return 'Enter the easting and northing of the start point, or click it on the map.';
  }
  if (typedCourses(deed.courses).length === 0) return 'Enter the first course.';
  return null;
}

export async function plotDeed(deed: Deed): Promise<PlottedDeed> {
  const crs = deed.crs.trim();
  const traverse = await computeTraverse({
    crs,
    unit: deed.unit === 'vara' ? `vara=${Number(deed.varaMetres)}` : String(deed.unit),
    start: [Number(deed.easting), Number(deed.northing)],
    azimuthsFrom: deed.azimuthsFrom,
    packedAngles: deed.packedAngles,
    courses: typedCourses(deed.courses).map(traverseCourse),
    adjustment: deed.adjustment === 'none' ? undefined : deed.adjustment,
  });
  const lonLat = await coordinatesToLonLat(crs, new Float64Array(traverse.drawnLine.flat()));
  const drawnLine = traverse.drawnLine.map((_, index): [number, number] => [
    lonLat[2 * index],
    lonLat[2 * index + 1],
  ]);
  return { deed, traverse, drawnLine };
}

export interface Parcel {
  coords: [number, number][];
  properties: Record<string, string>;
}

export function parcelOf({ drawnLine, traverse }: PlottedDeed): Parcel | null {
  const { area, closes, closureRatio } = traverse;
  if ('noAreaBecause' in area) return null;
  return {
    coords: closes ? drawnLine.slice(0, -1) : drawnLine,
    properties: {
      acres: area.acres.toFixed(3),
      ...(closureRatio === null ? {} : { closure_ratio: `1:${Math.round(closureRatio)}` }),
    },
  };
}
