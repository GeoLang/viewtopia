import {
  type BranchFeature,
  commitFeatureInserts,
  createBranch,
  createDataset,
  type FeatureInsert,
  fetchBranches,
  fetchBranchFeatures,
  fetchBranchFeaturesInBounds,
  fetchDatasets,
  fetchNativeGeometry,
} from '../../lib/branchFeatures';
import { type DatasetFieldType, setDatasetFields } from '../../lib/datasetSchema';
import { randomUuid } from '../../lib/randomUuid';
import { type CogoLine, coursesFromCogoFields } from '../../overlay/projicio';
import { attachDataset } from '../../projects/api';
import { boundaryOf, type Deed, type PlottedDeed, rowOfCourse, unitText } from './deed';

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

interface ParcelProperties {
  name: string;
  acres: number;
  closure_ratio: number | null;
  course_count: number;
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

interface LineProperties {
  Direction: number;
  Distance: number | null;
  Radius: number | null;
  ArcLength: number | null;
  Radius2: number | null;
  is_ground: 0 | 1;
  scale: number;
  rotation: number;
  parcel_id: string;
  course: number;
}

function datasetName(projectId: string, dataset: SurveyDataset): string {
  // ptolemy refuses a second dataset of the same name by the same user, in another project too
  return `${dataset.name} ${projectId}`;
}

async function findBranch(projectId: string, dataset: SurveyDataset): Promise<string | null> {
  const datasets = await fetchDatasets();
  const found = datasets.find(
    ({ name, project_id }) =>
      name === datasetName(projectId, dataset) && project_id === projectId,
  );
  if (!found) return null;
  const branch = (await fetchBranches(found.id)).find(({ name }) => name === MAIN_BRANCH);
  if (!branch) throw new Error(`the dataset "${dataset.name}" has no branch ${MAIN_BRANCH}`);
  return branch.id;
}

async function findOrCreateBranch(projectId: string, dataset: SurveyDataset): Promise<string> {
  const existing = await findBranch(projectId, dataset);
  if (existing) return existing;
  const created = await createDataset(
    datasetName(projectId, dataset),
    dataset.geometryType,
  );
  await setDatasetFields(
    created.id,
    Object.entries(dataset.fields).map(([name, field_type]) => ({
      name,
      field_type,
      required: false,
    })),
  );
  const branch = await createBranch(created.id, MAIN_BRANCH);
  await attachDataset(created.id, projectId);
  return branch.id;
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
  feature: BranchFeature;
  name: string;
}

function propertiesOf(parcel: SavedParcel): ParcelProperties {
  return parcel.feature.properties as unknown as ParcelProperties;
}

export async function fetchSavedParcels(projectId: string): Promise<SavedParcel[]> {
  const branchId = await findBranch(projectId, PARCELS);
  if (!branchId) return [];
  const { features, isTruncated } = await fetchBranchFeatures(branchId);
  if (isTruncated) throw new Error('the project has too many saved parcels to list');
  return features.map((feature) => ({ feature, name: String(feature.properties.name) }));
}

export async function saveParcel(
  projectId: string,
  name: string,
  { deed, traverse, drawnLine }: PlottedDeed,
): Promise<void> {
  if ('noAreaBecause' in traverse.area) {
    throw new Error(`the deed has no area: ${traverse.area.noAreaBecause}`);
  }
  const srid = epsgCode(deed.crs);
  if ((await fetchSavedParcels(projectId)).some((parcel) => parcel.name === name)) {
    throw new Error(`the project has a parcel named "${name}" already`);
  }
  const parcelId = randomUuid();
  const lines = traverse.courses.map((course, index): FeatureInsert => {
    const start = index === 0 ? 0 : traverse.courses[index - 1].drawnEnd;
    const partOf = (line: [number, number][]): GeoJSON.LineString => ({
      type: 'LineString',
      coordinates: line.slice(start, course.drawnEnd + 1),
    });
    const properties: LineProperties = {
      Direction: course.direction,
      Distance: course.distance,
      Radius: course.radius,
      ArcLength: course.arcLength,
      Radius2: null,
      is_ground: deed.ground.distances === 'grid' ? 0 : 1,
      scale: course.scale,
      rotation: traverse.rotationDegrees,
      parcel_id: parcelId,
      course: index + 1,
    };
    return {
      id: randomUuid(),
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
    unit: unitText(deed),
    crs: deed.crs.trim(),
    adjustment: deed.adjustment,
    // courses open as degrees, minutes and seconds, so a packed rotation is saved in degrees
    rotation: deed.packedAngles ? String(traverse.rotationDegrees) : deed.rotation.trim(),
    distances: deed.ground.distances,
    project_factor: deed.ground.projectFactor,
    height_above_geoid: deed.ground.heightAboveGeoid,
    geoid_height: deed.ground.geoidHeight,
    height_unit: deed.ground.heightUnit,
  };
  const parcel: FeatureInsert = {
    id: parcelId,
    properties: { ...properties },
    geometry: closedRing(boundaryOf(drawnLine, traverse.closes)),
    native: { geometry: closedRing(boundaryOf(traverse.drawnLine, traverse.closes)), srid },
  };
  const lineBranch = await findOrCreateBranch(projectId, PARCEL_LINES);
  const parcelBranch = await findOrCreateBranch(projectId, PARCELS);
  await commitFeatureInserts(lineBranch, lines, `add the lines of parcel ${name}`);
  await commitFeatureInserts(parcelBranch, [parcel], `add parcel ${name}`);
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

async function fetchLines(branchId: string, parcel: SavedParcel): Promise<BranchFeature[]> {
  const { features, isTruncated } = await fetchBranchFeaturesInBounds(
    branchId,
    boundsOf(parcel.feature),
  );
  if (isTruncated) throw new Error('too many saved lines are around this parcel to read it');
  const lines = features
    .filter(({ properties }) => properties.parcel_id === parcel.feature.id)
    .sort((first, second) => Number(first.properties.course) - Number(second.properties.course));
  const { course_count: courseCount } = propertiesOf(parcel);
  const isComplete =
    lines.length === courseCount &&
    lines.every(({ properties }, index) => properties.course === index + 1);
  if (!isComplete) {
    throw new Error(`"${parcel.name}" has ${courseCount} courses and ${lines.length} saved lines`);
  }
  return lines;
}

export async function openParcel(projectId: string, parcel: SavedParcel): Promise<Deed> {
  const lineBranch = await findBranch(projectId, PARCEL_LINES);
  if (!lineBranch) throw new Error(`the project has no dataset "${PARCEL_LINES.name}"`);
  const saved = propertiesOf(parcel);
  const lines = await fetchLines(lineBranch, parcel);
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
    fetchNativeGeometry(lineBranch, lines[0].id),
  ]);
  if (firstLine.geometry.type !== 'LineString' || firstLine.srid !== epsgCode(saved.crs)) {
    throw new Error(`the first line of "${parcel.name}" is not a line in ${saved.crs}`);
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

