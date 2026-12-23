import {
  type BranchCommit,
  type BranchFeature,
  commitToBranches,
  createBranch,
  createDataset,
  type DatasetRecord,
  type FeatureInsert,
  type FeatureOperation,
  fetchBranches,
  fetchBranchFeature,
  fetchBranchFeatureCount,
  fetchBranchFeatures,
  fetchBranchFeaturesInBounds,
  fetchBranchHead,
  fetchChangedFeatureIds,
  fetchDatasets,
  fetchHeadOrNull,
  fetchNativeGeometry,
  isCreatedByViewer,
} from '../../lib/branchFeatures';
import { type DatasetFieldType, setDatasetFields } from '../../lib/datasetSchema';
import { randomUuid } from '../../lib/randomUuid';
import {
  type CogoLine,
  computeTraverse,
  coursesFromCogoFields,
  type TraverseResult,
} from '../../overlay/projicio';
import { attachDataset, PtolemyRequestError } from '../../projects/api';
import {
  boundaryOf,
  type Deed,
  type PlottedDeed,
  rowOfCourse,
  traverseInput,
  unitText,
} from './deed';

const MAIN_BRANCH = 'main';

interface SurveyDataset {
  name: string;
  geometryType: 'polygon' | 'linestring';
  fields: Record<string, DatasetFieldType>;
}

const PARCELS: SurveyDataset = {
  name: 'Survey parcels',
  geometryType: 'polygon',
  fields: {
    name: 'string',
    acres: 'float',
    closure_ratio: 'float',
    course_count: 'integer',
    unit: 'string',
    crs: 'string',
    adjustment: 'string',
    rotation: 'string',
    distances: 'string',
    project_factor: 'string',
    height_above_geoid: 'string',
    geoid_height: 'string',
    height_unit: 'string',
    entered_deed: 'object',
  },
};

// ArcGIS names the first five fields, and requires null in the ones a line has no value for
const PARCEL_LINES: SurveyDataset = {
  name: 'Survey parcel lines',
  geometryType: 'linestring',
  fields: {
    Direction: 'float',
    Distance: 'float',
    Radius: 'float',
    ArcLength: 'float',
    Radius2: 'float',
    is_ground: 'integer',
    scale: 'float',
    rotation: 'float',
    parcel_id: 'string',
    course: 'integer',
  },
};

interface DeedSettings {
  unit: string;
  crs: string;
  adjustment: Deed['adjustment'];
  rotation: string;
  distances: Deed['ground']['distances'];
  project_factor: string;
  height_above_geoid: string;
  geoid_height: string;
  height_unit: string | null;
}

interface ParcelProperties extends DeedSettings {
  name: string;
  acres: number;
  closure_ratio: number | null;
  course_count: number;
  entered_deed: Deed;
}

interface CourseMeasurements {
  Direction: number;
  Distance: number | null;
  Radius: number | null;
  ArcLength: number | null;
  Radius2: number | null;
  is_ground: 0 | 1;
  scale: number;
  rotation: number;
}

interface LineProperties extends CourseMeasurements {
  parcel_id: string;
  course: number;
}

function datasetName(projectId: string, dataset: SurveyDataset): string {
  // ptolemy refuses a second dataset of the same name by the same user, in another project too
  return `${dataset.name} ${projectId}`;
}

async function fetchMainBranchId({ id }: DatasetRecord): Promise<string | undefined> {
  return (await fetchBranches(id)).find(({ name }) => name === MAIN_BRANCH)?.id;
}

async function findAttached(projectId: string, dataset: SurveyDataset): Promise<DatasetRecord[]> {
  // ptolemy accepts the same name from each user, so members who first save together make two
  return (await fetchDatasets()).filter(
    ({ name, project_id }) =>
      name === datasetName(projectId, dataset) && project_id === projectId,
  );
}

async function findBranches(projectId: string, dataset: SurveyDataset): Promise<string[]> {
  const attached = await findAttached(projectId, dataset);
  const branchIds = await Promise.all(attached.map(fetchMainBranchId));
  return branchIds.filter((branchId) => branchId !== undefined);
}

async function findUnattached(
  projectId: string,
  dataset: SurveyDataset,
): Promise<DatasetRecord | undefined> {
  return (await fetchDatasets()).find(
    (record) =>
      record.name === datasetName(projectId, dataset) &&
      record.project_id === null &&
      isCreatedByViewer(record),
  );
}

async function findOrCreateBranch(projectId: string, dataset: SurveyDataset): Promise<string> {
  const [attachedBranchId] = await findBranches(projectId, dataset);
  if (attachedBranchId) return attachedBranchId;
  const [attachedWithoutBranch] = await findAttached(projectId, dataset);
  const record =
    attachedWithoutBranch ??
    (await findUnattached(projectId, dataset)) ??
    (await createDataset(datasetName(projectId, dataset), dataset.geometryType));
  const existingBranchId = await fetchMainBranchId(record);
  if (existingBranchId && (await fetchBranchFeatureCount(existingBranchId)) > 0) {
    throw new Error(`the dataset "${record.name}" was detached from the project, attach it again`);
  }
  await setDatasetFields(
    record.id,
    Object.entries(dataset.fields).map(([name, field_type]) => ({
      name,
      field_type,
      required: false,
    })),
  );
  const branchId = existingBranchId ?? (await createBranch(record.id, MAIN_BRANCH)).id;
  // ptolemy lets only the dataset's admin attach it, and any project editor can save
  if (!attachedWithoutBranch) await attachDataset(record.id, projectId);
  return branchId;
}

function epsgCode(crs: string): number {
  const code = /^EPSG:(\d+)$/i.exec(crs.trim())?.[1];
  if (!code) throw new Error(`a parcel is saved in an EPSG CRS, and "${crs}" is not one`);
  return Number(code);
}

function closedRing(boundary: [number, number][]): GeoJSON.Polygon {
  return { type: 'Polygon', coordinates: [[...boundary, boundary[0]]] };
}

export interface SavedParcel {
  branchId: string;
  id: string;
  name: string;
}

export async function fetchSavedParcels(projectId: string): Promise<SavedParcel[]> {
  const branches = await Promise.all(
    (await findBranches(projectId, PARCELS)).map(async (branchId) => ({
      branchId,
      ...(await fetchBranchFeatures(branchId)),
    })),
  );
  if (branches.some(({ isTruncated }) => isTruncated)) {
    throw new Error('the project has too many saved parcels to list');
  }
  return branches.flatMap(({ branchId, features }) =>
    features.map(({ id, properties }) => ({ branchId, id, name: String(properties.name) })),
  );
}

function deedSettings(deed: Deed, { rotationDegrees }: TraverseResult): DeedSettings {
  return {
    unit: unitText(deed),
    crs: deed.crs.trim(),
    adjustment: deed.adjustment,
    // courses made from the saved lines are in degrees, minutes and seconds, which packed angles misread
    rotation: deed.packedAngles ? String(rotationDegrees) : deed.rotation.trim(),
    distances: deed.ground.distances,
    project_factor: deed.ground.projectFactor,
    height_above_geoid: deed.ground.heightAboveGeoid,
    geoid_height: deed.ground.geoidHeight,
    height_unit: deed.ground.heightUnit,
  };
}

function courseMeasurements(deed: Deed, traverse: TraverseResult): CourseMeasurements[] {
  return traverse.courses.map((course) => ({
    Direction: course.direction,
    Distance: course.distance,
    Radius: course.radius,
    ArcLength: course.arcLength,
    Radius2: null,
    is_ground: deed.ground.distances === 'grid' ? 0 : 1,
    scale: course.scale,
    rotation: traverse.rotationDegrees,
  }));
}

interface ParcelIdentity {
  id: string;
  name: string;
  lineIds: string[];
}

interface ParcelFeatures {
  parcel: FeatureInsert;
  lines: FeatureInsert[];
}

function parcelFeatures(
  { deed, traverse, drawnLine }: PlottedDeed,
  { id, name, lineIds }: ParcelIdentity,
): ParcelFeatures {
  if ('noAreaBecause' in traverse.area) {
    throw new Error(`the deed has no area: ${traverse.area.noAreaBecause}`);
  }
  const srid = epsgCode(deed.crs);
  const lines = courseMeasurements(deed, traverse).map((measurements, index): FeatureInsert => {
    const start = index === 0 ? 0 : traverse.courses[index - 1].drawnEnd;
    const partOf = (line: [number, number][]): GeoJSON.LineString => ({
      type: 'LineString',
      coordinates: line.slice(start, traverse.courses[index].drawnEnd + 1),
    });
    const properties: LineProperties = { ...measurements, parcel_id: id, course: index + 1 };
    return {
      id: lineIds[index],
      properties: { ...properties },
      geometry: partOf(drawnLine),
      native: { geometry: partOf(traverse.drawnLine), srid },
    };
  });
  const properties: ParcelProperties = {
    name,
    acres: traverse.area.acres,
    closure_ratio: traverse.closureRatio,
    course_count: lines.length,
    ...deedSettings(deed, traverse),
    entered_deed: deed,
  };
  const parcel: FeatureInsert = {
    id,
    properties: { ...properties },
    geometry: closedRing(boundaryOf(drawnLine, traverse.closes)),
    native: { geometry: closedRing(boundaryOf(traverse.drawnLine, traverse.closes)), srid },
  };
  return { parcel, lines };
}

const CONFLICT = 409;

async function commitParcel(
  name: string,
  message: string,
  commits: BranchCommit[],
): Promise<{ newHeads: string[] }> {
  try {
    return await commitToBranches(commits, message);
  } catch (reason) {
    if (reason instanceof PtolemyRequestError && reason.status === CONFLICT) {
      throw new Error(`"${name}" was not saved, another save landed at the same time. Save again.`);
    }
    throw reason;
  }
}

export async function saveParcel(
  projectId: string,
  name: string,
  plotted: PlottedDeed,
): Promise<void> {
  const { parcel, lines } = parcelFeatures(plotted, {
    id: randomUuid(),
    name,
    lineIds: plotted.traverse.courses.map(() => randomUuid()),
  });
  if ((await fetchSavedParcels(projectId)).some((saved) => saved.name === name)) {
    throw new Error(`the project has a parcel named "${name}" already`);
  }
  const lineBranch = await findOrCreateBranch(projectId, PARCEL_LINES);
  const parcelBranch = await findOrCreateBranch(projectId, PARCELS);
  const [lineHead, parcelHead] = await Promise.all([
    fetchHeadOrNull(lineBranch),
    fetchHeadOrNull(parcelBranch),
  ]);
  const insertOf = (feature: FeatureInsert) => ({ type: 'insert' as const, ...feature });
  await commitParcel(name, `add parcel ${name}`, [
    { branchId: lineBranch, expectedHead: lineHead, operations: lines.map(insertOf) },
    { branchId: parcelBranch, expectedHead: parcelHead, operations: [insertOf(parcel)] },
  ]);
}

function boundsOf(feature: BranchFeature): [number, number, number, number] {
  if (feature.geometry?.type !== 'Polygon') {
    throw new Error(`parcel ${feature.id} is not a polygon`);
  }
  const positions = feature.geometry.coordinates.flat();
  const longitudes = positions.map(([longitude]) => longitude);
  const latitudes = positions.map(([, latitude]) => latitude);
  return [
    Math.min(...longitudes),
    Math.min(...latitudes),
    Math.max(...longitudes),
    Math.max(...latitudes),
  ];
}

interface SavedLines {
  branchId: string;
  head: string;
  lines: BranchFeature[];
}

async function fetchLinesInBranch(branchId: string, parcel: BranchFeature): Promise<SavedLines> {
  const head = await fetchBranchHead(branchId);
  const { features, isTruncated } = await fetchBranchFeaturesInBounds(branchId, boundsOf(parcel));
  if (isTruncated) throw new Error('too many saved lines are around this parcel to read it');
  const lines = features
    .filter(({ properties }) => properties.parcel_id === parcel.id)
    .sort((first, second) => Number(first.properties.course) - Number(second.properties.course));
  return { branchId, head, lines };
}

async function fetchLines(projectId: string, parcel: BranchFeature): Promise<SavedLines> {
  const { name, course_count: courseCount } = parcel.properties;
  const branchIds = await findBranches(projectId, PARCEL_LINES);
  const branches = await Promise.all(
    branchIds.map((branchId) => fetchLinesInBranch(branchId, parcel)),
  );
  const saved = branches.find(({ lines }) => lines.length > 0);
  if (!saved) throw new Error(`"${name}" has no saved lines in the project`);
  const { lines } = saved;
  const isComplete =
    lines.length === courseCount &&
    lines.every(({ properties }, index) => properties.course === index + 1);
  if (!isComplete) {
    throw new Error(`"${name}" has ${courseCount} courses and ${lines.length} saved lines`);
  }
  return saved;
}

function hasSameValues(computed: object, saved: Record<string, unknown>): boolean {
  return Object.entries(computed).every(([field, value]) => {
    const savedValue = saved[field];
    return typeof value === 'number' && typeof savedValue === 'number'
      ? Math.abs(value - savedValue) <= 1e-9 * Math.max(1, Math.abs(value))
      : value === savedValue;
  });
}

async function matchesSaved(
  entered: Deed,
  parcel: BranchFeature,
  lines: BranchFeature[],
): Promise<boolean> {
  const traverse = await computeTraverse(traverseInput(entered));
  const measurements = courseMeasurements(entered, traverse);
  return (
    hasSameValues(deedSettings(entered, traverse), parcel.properties) &&
    measurements.length === lines.length &&
    lines.every(({ properties }, index) => hasSameValues(measurements[index], properties))
  );
}

async function deedFromLines(
  saved: ParcelProperties,
  { branchId, lines }: SavedLines,
): Promise<Deed> {
  const cogoLines = lines.map((line): CogoLine & { radius2: number | null } => {
    const properties = line.properties as unknown as LineProperties;
    return {
      direction: properties.Direction,
      distance: properties.Distance,
      radius: properties.Radius,
      arcLength: properties.ArcLength,
      radius2: properties.Radius2,
    };
  });
  const [courses, firstLine] = await Promise.all([
    coursesFromCogoFields(saved.crs, saved.unit, cogoLines),
    fetchNativeGeometry(branchId, lines[0].id),
  ]);
  if (firstLine.geometry.type !== 'LineString' || firstLine.srid !== epsgCode(saved.crs)) {
    throw new Error(`the first line of "${saved.name}" is not a line in ${saved.crs}`);
  }
  const [easting, northing] = firstLine.geometry.coordinates[0];
  const [unit, varaMetres = ''] = saved.unit.split('=');
  return {
    crs: saved.crs,
    unit,
    varaMetres,
    easting: String(easting),
    northing: String(northing),
    azimuthsFrom: 'north',
    packedAngles: false,
    rotation: saved.rotation,
    adjustment: saved.adjustment,
    ground: {
      distances: saved.distances,
      projectFactor: saved.project_factor,
      heightAboveGeoid: saved.height_above_geoid,
      geoidHeight: saved.geoid_height,
      heightUnit: saved.height_unit,
    },
    courses: courses.map(rowOfCourse),
  };
}

export interface OpenedParcel {
  deed: Deed;
  parcel: Pick<BranchFeature, 'id' | 'properties'>;
  lines: Pick<BranchFeature, 'id' | 'properties'>[];
  parcelBranch: { id: string; head: string };
  lineBranch: { id: string; head: string };
}

export async function openParcel(
  projectId: string,
  { branchId, id, name }: SavedParcel,
): Promise<OpenedParcel> {
  const head = await fetchBranchHead(branchId);
  const parcel = await fetchBranchFeature(branchId, id);
  if (!parcel) throw new Error(`"${name}" was deleted from the project`);
  const savedLines = await fetchLines(projectId, parcel);
  const { lines } = savedLines;
  const properties = parcel.properties as unknown as ParcelProperties;
  const entered = properties.entered_deed;
  // ArcGIS and the dataset editor change a saved line and leave entered_deed as it was
  const deed = (await matchesSaved(entered, parcel, lines))
    ? entered
    : await deedFromLines(properties, savedLines);
  return {
    deed: {
      ...deed,
      courses: deed.courses.map((row, index) => ({ ...row, id: lines[index]?.id ?? row.id })),
    },
    parcel,
    lines,
    parcelBranch: { id: branchId, head },
    lineBranch: { id: savedLines.branchId, head: savedLines.head },
  };
}

export async function updateParcel(
  opened: OpenedParcel,
  plotted: PlottedDeed,
): Promise<OpenedParcel> {
  const { parcelBranch, lineBranch } = opened;
  const name = String(opened.parcel.properties.name);
  const written = parcelFeatures(plotted, {
    id: opened.parcel.id,
    name,
    lineIds: plotted.deed.courses.map((row) => row.id),
  });
  const savedLines = new Map(opened.lines.map((line) => [line.id, line]));
  const parcel = {
    ...written.parcel,
    properties: { ...opened.parcel.properties, ...written.parcel.properties },
  };
  const lines = written.lines.map((line) => ({
    ...line,
    properties: { ...savedLines.get(line.id)?.properties, ...line.properties },
  }));
  const lineIds = new Set(lines.map(({ id }) => id));
  const lineOperations: FeatureOperation[] = [
    ...opened.lines
      .filter(({ id }) => !lineIds.has(id))
      .map(({ id }) => ({ type: 'delete' as const, id })),
    ...lines.map((line) => ({
      type: savedLines.has(line.id) ? ('update' as const) : ('insert' as const),
      ...line,
    })),
  ];

  const [parcelHead, lineHead] = await Promise.all([
    fetchBranchHead(parcelBranch.id),
    fetchBranchHead(lineBranch.id),
  ]);
  const changedIds = await Promise.all([
    fetchChangedFeatureIds(parcelBranch.head, parcelHead),
    fetchChangedFeatureIds(lineBranch.head, lineHead),
  ]);
  if (changedIds.flat().some((id) => id === parcel.id || savedLines.has(id))) {
    throw new Error(
      `"${name}" was changed after you opened it, so your changes were not saved. Open the deed again to get the saved version.`,
    );
  }
  const { newHeads } = await commitParcel(name, `change parcel ${name}`, [
    { branchId: lineBranch.id, expectedHead: lineHead, operations: lineOperations },
    {
      branchId: parcelBranch.id,
      expectedHead: parcelHead,
      operations: [{ type: 'update', ...parcel }],
    },
  ]);
  return {
    deed: plotted.deed,
    parcel,
    lines,
    lineBranch: { id: lineBranch.id, head: newHeads[0] },
    parcelBranch: { id: parcelBranch.id, head: newHeads[1] },
  };
}
