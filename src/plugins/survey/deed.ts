import { randomUuid } from '../../lib/randomUuid';
import {
  computeTraverse,
  coordinatesToLonLat,
  type CurveElements,
  type DescriptionClause,
  type GroundDistances,
  type SurveySettings,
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
  clause?: { text: string; unreadBecause: string | null };
}

export function blankCourse(): CourseRow {
  return {
    id: randomUuid(),
    type: 'line',
    direction: '',
    distance: '',
    turn: 'right',
    radius: '',
    centralAngle: '',
    arc: '',
    chord: '',
    tangent: '',
    degreeOfCurve: '',
    degreeDefinition: 'arc',
  };
}

export function rowOfCourse(course: TraverseCourse): CourseRow {
  const row = { ...blankCourse(), type: course.type };
  if (course.type === 'line') {
    return { ...row, direction: course.direction, distance: course.distance };
  }
  const { degreeOfCurve, ...lengthsAndAngle } = course.elements;
  return {
    ...row,
    ...lengthsAndAngle,
    turn: course.turn,
    direction: course.type === 'curve' ? course.chordDirection : '',
    degreeOfCurve: degreeOfCurve?.angle ?? '',
    degreeDefinition: degreeOfCurve?.definition ?? 'arc',
  };
}

export function rowsOfDescription(clauses: DescriptionClause[]): CourseRow[] {
  return clauses.flatMap((clause): CourseRow[] => {
    if (clause.reading === 'course') {
      return [{ ...rowOfCourse(clause.course), clause: { text: clause.text, unreadBecause: null } }];
    }
    if (clause.reading === 'unread') {
      return [{ ...blankCourse(), clause: { text: clause.text, unreadBecause: clause.reason } }];
    }
    return [];
  });
}

export interface GroundSettings {
  distances: 'grid' | 'groundByHeights' | 'groundByFactor';
  projectFactor: string;
  heightAboveGeoid: string;
  geoidHeight: string;
  heightUnit: string | null;
}

export const GRID_DISTANCES: GroundSettings = {
  distances: 'grid',
  projectFactor: '',
  heightAboveGeoid: '',
  geoidHeight: '',
  heightUnit: null,
};

export interface Deed {
  crs: string;
  unit: string | null;
  varaMetres: string;
  easting: string;
  northing: string;
  azimuthsFrom: SurveySettings['azimuthsFrom'];
  packedAngles: boolean;
  rotation: string;
  ground: GroundSettings;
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

export function isBlank(row: CourseRow): boolean {
  return TYPED_FIELDS.every((field) => row[field].trim() === '');
}

function typedCourses(rows: CourseRow[]): CourseRow[] {
  const typedCount = rows.reduce(
    (count, row, index) =>
      isBlank(row) && !row.clause?.unreadBecause ? count : index + 1,
    0,
  );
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

export function isNumber(text: string): boolean {
  return text.trim() !== '' && Number.isFinite(Number(text));
}

function missingFromGround(ground: GroundSettings): string | null {
  switch (ground.distances) {
    case 'grid':
      return null;
    case 'groundByFactor':
      return isNumber(ground.projectFactor) ? null : 'Enter the project factor.';
    case 'groundByHeights':
      if (!isNumber(ground.heightAboveGeoid)) return 'Enter the height above sea level.';
      if (!isNumber(ground.geoidHeight)) return 'Enter the geoid height.';
      return ground.heightUnit ? null : 'Pick the unit of the heights.';
  }
}

export function missingFromSettings(deed: Deed): string | null {
  if (!deed.unit) return 'Pick the unit the deed is written in.';
  if (deed.unit === 'vara' && !isNumber(deed.varaMetres)) return 'Enter the length of a vara.';
  if (!deed.crs.trim()) return 'Enter a projected CRS.';
  return missingFromGround(deed.ground);
}

export function missingFromDeed(deed: Deed): string | null {
  const missing = missingFromSettings(deed);
  if (missing) return missing;
  if (!isNumber(deed.easting) || !isNumber(deed.northing)) {
    return 'Enter the easting and northing of the start point, or click it on the map.';
  }
  const courses = typedCourses(deed.courses);
  if (courses.length === 0) return 'Enter the first course.';
  const unread = courses.findIndex((row) => isBlank(row) && row.clause?.unreadBecause);
  if (unread !== -1) return `Fill in course ${unread + 1} or remove it, its clause was not read.`;
  return null;
}

export function unitText(deed: Deed): string {
  return deed.unit === 'vara' ? `vara=${Number(deed.varaMetres)}` : String(deed.unit);
}

function groundDistances(ground: GroundSettings): GroundDistances | undefined {
  switch (ground.distances) {
    case 'grid':
      return undefined;
    case 'groundByFactor':
      return { type: 'projectFactor', factor: Number(ground.projectFactor) };
    case 'groundByHeights':
      return {
        type: 'heights',
        aboveGeoid: Number(ground.heightAboveGeoid),
        geoid: Number(ground.geoidHeight),
        unit: String(ground.heightUnit),
      };
  }
}

export function surveySettings(deed: Deed): SurveySettings {
  return {
    crs: deed.crs.trim(),
    unit: unitText(deed),
    azimuthsFrom: deed.azimuthsFrom,
    packedAngles: deed.packedAngles,
    rotation: deed.rotation.trim() || undefined,
    groundDistances: groundDistances(deed.ground),
  };
}

export function traverseInput(deed: Deed): TraverseInput {
  return {
    settings: surveySettings(deed),
    start: [Number(deed.easting), Number(deed.northing)],
    courses: typedCourses(deed.courses).map(traverseCourse),
    adjustment: deed.adjustment === 'none' ? undefined : deed.adjustment,
  };
}

export async function plotDeed(deed: Deed): Promise<PlottedDeed> {
  const traverse = await computeTraverse(traverseInput(deed));
  const lonLat = await coordinatesToLonLat(
    deed.crs.trim(),
    new Float64Array(traverse.drawnLine.flat()),
  );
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

export function boundaryOf(drawnLine: [number, number][], closes: boolean): [number, number][] {
  return closes ? drawnLine.slice(0, -1) : drawnLine;
}

export function parcelOf({ drawnLine, traverse }: PlottedDeed): Parcel | null {
  const { area, closes, closureRatio } = traverse;
  if ('noAreaBecause' in area) return null;
  return {
    coords: boundaryOf(drawnLine, closes),
    properties: {
      acres: area.acres.toFixed(3),
      ...(closureRatio === null ? {} : { closure_ratio: `1:${Math.round(closureRatio)}` }),
    },
  };
}
