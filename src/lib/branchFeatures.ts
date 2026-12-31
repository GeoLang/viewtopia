// Reads and writes for one ptolemy branch's features, shared by the panels that
// draw them and by the offline sync engine.
//
// The vertical endpoints (/fields, /construction/surveys, /incidents) project
// attributes out of a branch and drop the geometry column, so a panel that wants
// to draw a row joins it back from /branches/{id}/features on the same feature id.

import { PtolemyRequestError } from '../projects/api';
import { getAuthToken } from '../features/auth/store';
import { apiHeaders, noticeRefusal } from './apiAuth';
import { jwtSubject } from './jwt';
import { geojsonToWkbHex, wkbHexToGeojson } from './wkb';

const API = '/api/v1';
/** who ptolemy records as the author of everything the viewer writes */
export const BRANCH_AUTHOR = 'viewtopia';
/** the status of a request that never got a response */
const NO_RESPONSE = 0;

export interface BranchFeature {
  id: string;
  properties: Record<string, unknown>;
  /** null when wkb.ts does not decode the feature's WKB type */
  geometry: GeoJSON.Geometry | null;
}

interface RawFeature {
  id: string;
  geometry_wkb: number[];
  properties: Record<string, unknown>;
}

function toHex(bytes: number[]): string {
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
}

function decode(hex: string): GeoJSON.Geometry | null {
  try {
    return wkbHexToGeojson(hex);
  } catch {
    // curve types and truncated bytes have no GeoJSON here
    return null;
  }
}

export function geometryOf(bytes: number[] | undefined): GeoJSON.Geometry | null {
  if (!bytes?.length) return null;
  return decode(toHex(bytes));
}

function toBranchFeature(raw: RawFeature): BranchFeature {
  return {
    id: raw.id,
    properties: raw.properties ?? {},
    geometry: geometryOf(raw.geometry_wkb),
  };
}

function methodOf(init?: RequestInit): string {
  return init?.method ?? 'GET';
}

async function request(path: string, init?: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, { ...init, headers: apiHeaders(init?.headers) });
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new PtolemyRequestError(NO_RESPONSE, reason, methodOf(init), path);
  }
  if (!res.ok) noticeRefusal(res.status);
  return res;
}

async function requestError(
  res: Response,
  path: string,
  init?: RequestInit,
): Promise<PtolemyRequestError> {
  return new PtolemyRequestError(res.status, await res.text(), methodOf(init), path);
}

export async function requestOk(path: string, init?: RequestInit): Promise<Response> {
  const res = await request(path, init);
  if (!res.ok) throw await requestError(res, path, init);
  return res;
}

export interface NamedRecord {
  id: string;
  name: string;
}

export interface DatasetRecord extends NamedRecord {
  geometry_type: string;
  project_id: string | null;
  visibility: 'public' | 'private';
  created_by: string;
}

export async function fetchDatasets(): Promise<DatasetRecord[]> {
  const res = await requestOk('/datasets');
  return (await res.json()) as DatasetRecord[];
}

export function isCreatedByViewer(dataset: DatasetRecord): boolean {
  const token = getAuthToken();
  // ptolemy records the token's subject as the creator, and created_by only when there is no token
  return dataset.created_by === ((token && jwtSubject(token)) ?? BRANCH_AUTHOR);
}

export async function createDataset(name: string, geometryType: string): Promise<DatasetRecord> {
  const res = await requestOk('/datasets', {
    method: 'POST',
    body: JSON.stringify({ name, geometry_type: geometryType, created_by: BRANCH_AUTHOR }),
  });
  return (await res.json()) as DatasetRecord;
}

export async function deleteDataset(datasetId: string): Promise<void> {
  await requestOk(`/datasets/${datasetId}`, { method: 'DELETE' });
}

export async function fetchBranches(datasetId: string): Promise<NamedRecord[]> {
  const res = await requestOk(`/datasets/${datasetId}/branches`);
  return (await res.json()) as NamedRecord[];
}

export interface DatasetContents {
  branches: number;
  versions: number;
  attachments: number;
  columns: number;
}

export async function fetchDatasetContents(datasetId: string): Promise<DatasetContents> {
  const response = await requestOk(`/datasets/${datasetId}/contents`);
  return (await response.json()) as DatasetContents;
}

export async function makeDatasetPublic(datasetId: string): Promise<void> {
  await requestOk(`/datasets/${datasetId}`, { method: 'PATCH', body: JSON.stringify({ visibility: 'public' }) });
}

export interface BranchDataset {
  datasetIds: string[];
  attribution: string | undefined;
}

export interface CreditedBranch extends BranchDataset {
  id: string;
}

export interface DatasetMetadata {
  description: string;
  license: string | null;
  license_url: string | null;
  attribution: string | null;
}

export async function fetchDatasetMetadata(datasetId: string): Promise<DatasetMetadata> {
  const response = await requestOk(`/datasets/${datasetId}/metadata`);
  return (await response.json()) as DatasetMetadata;
}

export async function fetchDatasetAttribution(datasetId: string): Promise<string | undefined> {
  return (await fetchDatasetMetadata(datasetId)).attribution ?? undefined;
}

export async function fetchBranchDataset(branchId: string): Promise<BranchDataset> {
  const branch = (await (await requestOk(`/branches/${branchId}`)).json()) as { dataset_id: string };
  return { datasetIds: [branch.dataset_id], attribution: await fetchDatasetAttribution(branch.dataset_id) };
}

const BRANCH_LAYER_PREFIX = 'ptolemy-branch-';

/** The map layer one branch's features are drawn in. */
export function branchLayerId(branchId: string): string {
  return `${BRANCH_LAYER_PREFIX}${branchId}`;
}

/** The branch a layer draws, or null when the layer is not a branch's. */
export function branchIdOfLayer(layerId: string): string | null {
  return layerId.startsWith(BRANCH_LAYER_PREFIX)
    ? layerId.slice(BRANCH_LAYER_PREFIX.length)
    : null;
}

// ptolemy lowers a larger limit to 10,000
const FEATURES_PER_PAGE = 10_000;
export const MAX_BRANCH_FEATURES = 50_000;

export const BRANCH_TRUNCATED_NOTE =
  `The branch has over ${MAX_BRANCH_FEATURES.toLocaleString('en')} features, ` +
  `and only ${MAX_BRANCH_FEATURES.toLocaleString('en')} of them are loaded.`;

export async function fetchBranchFeatureCount(branchId: string): Promise<number> {
  const res = await requestOk(`/branches/${branchId}/features/count`);
  return ((await res.json()) as { count: number }).count;
}

export interface BranchFeatures {
  features: BranchFeature[];
  /** the branch has more than MAX_BRANCH_FEATURES */
  isTruncated: boolean;
}

async function fetchFeaturePages(
  pathOfNextPage: (read: BranchFeature[], limit: number) => string,
): Promise<BranchFeatures> {
  const features: BranchFeature[] = [];
  const readNextPage = async (limit: number): Promise<BranchFeature[]> => {
    const res = await requestOk(pathOfNextPage(features, limit));
    const page = (await res.json()) as { features: RawFeature[] };
    return page.features.map(toBranchFeature);
  };

  let page: BranchFeature[];
  do {
    page = await readNextPage(FEATURES_PER_PAGE);
    features.push(...page);
  } while (page.length === FEATURES_PER_PAGE && features.length < MAX_BRANCH_FEATURES);

  const isTruncated = page.length === FEATURES_PER_PAGE && (await readNextPage(1)).length > 0;
  return { features, isTruncated };
}

export function fetchBranchFeatures(branchId: string): Promise<BranchFeatures> {
  return fetchFeaturePages((read, limit) => {
    const last = read.at(-1);
    const cursor = last ? `&cursor=${last.id}` : '';
    return `/branches/${branchId}/features?limit=${limit}${cursor}`;
  });
}

export async function fetchBranchSample(branchId: string, limit: number): Promise<BranchFeature[]> {
  const response = await requestOk(`/branches/${branchId}/features?limit=${limit}`);
  const page = (await response.json()) as { features: RawFeature[] };
  return page.features.map(toBranchFeature);
}

export async function fetchBranchFeaturesInBounds(
  branchId: string,
  [west, south, east, north]: [number, number, number, number],
): Promise<BranchFeatures> {
  const response = await requestOk(
    `/branches/${branchId}/features/bbox?min_x=${west}&min_y=${south}&max_x=${east}&max_y=${north}&limit=${FEATURES_PER_PAGE}`,
  );
  const features = ((await response.json()) as RawFeature[]).map(toBranchFeature);
  return { features, isTruncated: features.length === FEATURES_PER_PAGE };
}

/** The branch as it stood at an RFC 3339 moment, rather than at its head. */
export function fetchBranchFeaturesAt(branchId: string, at: string): Promise<BranchFeatures> {
  return fetchFeaturePages(
    (read, limit) =>
      `/branches/${branchId}/features/at?at=${encodeURIComponent(at)}&limit=${limit}&offset=${read.length}`,
  );
}

/** A new branch of the dataset, empty or forked from an existing one. */
export async function createBranch(
  datasetId: string,
  name: string,
  forkFromBranchId?: string,
): Promise<NamedRecord> {
  const res = await requestOk(`/datasets/${datasetId}/branches`, {
    method: 'POST',
    body: JSON.stringify({
      name,
      created_by: BRANCH_AUTHOR,
      fork_from_branch: forkFromBranchId,
    }),
  });
  return (await res.json()) as NamedRecord;
}

/** How much ground the branch's live features cover once buffered by a distance. */
export interface BranchCoverage {
  featureCount: number;
  squareMeters: number;
}

export async function fetchBranchCoverage(
  branchId: string,
  distanceMeters: number,
): Promise<BranchCoverage> {
  const res = await requestOk(
    `/branches/${branchId}/analytics/coverage?distance=${distanceMeters}`,
  );
  const body = (await res.json()) as { feature_count: number; coverage_sq_meters: number };
  return { featureCount: body.feature_count, squareMeters: body.coverage_sq_meters };
}

/** The branch's features as a layer's GeoJSON, without the ones that have no geometry. */
export function branchFeatureCollection(
  features: BranchFeature[],
): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: features.flatMap((feature) =>
      feature.geometry
        ? [
            {
              type: 'Feature' as const,
              geometry: feature.geometry,
              properties: feature.properties,
            },
          ]
        : [],
    ),
  };
}

export interface BranchGeometry {
  /** feature id -> geometry, skipping features whose WKB type wkb.ts doesn't decode */
  geometry: Map<string, GeoJSON.Geometry>;
  isTruncated: boolean;
}

export async function fetchBranchGeometry(branchId: string): Promise<BranchGeometry> {
  const { features, isTruncated } = await fetchBranchFeatures(branchId);
  const geometry = new Map<string, GeoJSON.Geometry>();
  for (const feature of features) {
    if (feature.geometry) geometry.set(feature.id, feature.geometry);
  }
  return { geometry, isTruncated };
}

/** One feature at the branch head, or null when it is not live there. */
export async function fetchBranchFeature(
  branchId: string,
  featureId: string,
): Promise<BranchFeature | null> {
  const path = `/branches/${branchId}/features/${featureId}`;
  const res = await request(path);
  if (res.status === 404) return null;
  if (!res.ok) throw await requestError(res, path);
  const body = (await res.json()) as {
    feature_id: string;
    geometry_wkb_hex: string;
    properties: Record<string, unknown>;
  };
  return {
    id: body.feature_id,
    properties: body.properties ?? {},
    geometry: body.geometry_wkb_hex ? decode(body.geometry_wkb_hex) : null,
  };
}

export interface NativeGeometry {
  /** in the projected coordinates of `srid`, not longitude and latitude */
  geometry: GeoJSON.Geometry;
  srid: number;
}

export async function fetchNativeGeometry(
  branchId: string,
  featureId: string,
): Promise<NativeGeometry> {
  const response = await requestOk(`/branches/${branchId}/features/${featureId}/native`);
  const body = (await response.json()) as {
    native_geometry_wkb_hex: string | null;
    native_srid: number | null;
  };
  if (body.native_geometry_wkb_hex === null || body.native_srid === null) {
    throw new Error(`feature ${featureId} has no coordinates in an EPSG projected CRS`);
  }
  return { geometry: wkbHexToGeojson(body.native_geometry_wkb_hex), srid: body.native_srid };
}

export interface FeatureInsert {
  /** client-minted uuid, so the caller can find the feature again */
  id: string;
  properties: Record<string, unknown>;
  geometry: GeoJSON.Geometry;
  native?: NativeGeometry;
}

export type FeatureOperation =
  | ({ type: 'insert' | 'update' } & FeatureInsert)
  | { type: 'delete'; id: string };

function operationBody(operation: FeatureOperation): Record<string, unknown> {
  if (operation.type === 'delete') return { type: 'delete', feature_id: operation.id };
  const { type, id, geometry, properties, native } = operation;
  return {
    type,
    feature_id: id,
    geometry_wkb_hex: geojsonToWkbHex(geometry),
    properties,
    ...(native && {
      native_geometry_wkb_hex: geojsonToWkbHex(native.geometry),
      native_srid: native.srid,
    }),
  };
}

/** Commit new features to the branch head, one insert per shape. */
export async function commitFeatureInserts(
  branchId: string,
  inserts: FeatureInsert[],
  message: string,
): Promise<void> {
  await requestOk(`/branches/${branchId}/commit`, {
    method: 'POST',
    body: JSON.stringify({
      message,
      author: BRANCH_AUTHOR,
      operations: inserts.map((insert) => operationBody({ type: 'insert', ...insert })),
    }),
  });
}

export async function fetchHeadOrNull(branchId: string): Promise<string | null> {
  const response = await requestOk(`/branches/${branchId}`);
  return ((await response.json()) as { head: string | null }).head;
}

export async function fetchBranchHead(branchId: string): Promise<string> {
  const head = await fetchHeadOrNull(branchId);
  if (!head) throw new Error(`branch ${branchId} has no commit`);
  return head;
}

export async function fetchChangedFeatureIds(fromHead: string, toHead: string): Promise<string[]> {
  if (fromHead === toHead) return [];
  const response = await requestOk(`/diff/${fromHead}/${toHead}`);
  // ptolemy sends an operation as an object with one key, Insert, Update or Delete
  const { operations } = (await response.json()) as {
    operations: Record<string, { feature_id: string }>[];
  };
  return operations.flatMap((operation) =>
    Object.values(operation).map(({ feature_id }) => feature_id),
  );
}

export interface BranchCommit {
  branchId: string;
  /** null for a branch without a commit */
  expectedHead: string | null;
  operations: FeatureOperation[];
}

export async function commitToBranches(
  commits: BranchCommit[],
  message: string,
): Promise<{ newHeads: string[] }> {
  const response = await requestOk('/commits', {
    method: 'POST',
    body: JSON.stringify({
      message,
      author: BRANCH_AUTHOR,
      branches: commits.map(({ branchId, expectedHead, operations }) => ({
        branch_id: branchId,
        expected_head: expectedHead,
        operations: operations.map(operationBody),
      })),
    }),
  });
  const changesets = (await response.json()) as { id: string }[];
  return { newHeads: changesets.map(({ id }) => id) };
}

/**
 * Commit one feature's new attributes. An update that omits the geometry keeps
 * the one already on the branch, so a property-only edit sends properties alone.
 */
export async function commitFeatureUpdate(
  branchId: string,
  featureId: string,
  properties: Record<string, unknown>,
  geometry?: GeoJSON.Geometry,
): Promise<void> {
  await requestOk(`/branches/${branchId}/commit`, {
    method: 'POST',
    body: JSON.stringify({
      message: `edit feature ${featureId}`,
      author: BRANCH_AUTHOR,
      operations: [
        {
          type: 'update',
          feature_id: featureId,
          properties,
          ...(geometry ? { geometry_wkb_hex: geojsonToWkbHex(geometry) } : {}),
        },
      ],
    }),
  });
}
