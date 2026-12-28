import { requestOk, type BranchFeature } from '../../lib/branchFeatures';
import { bboxOf } from '../../toolbox/projection';

export type ShapeFamily = 'polygon' | 'line' | 'point';

export type CheckId =
  | 'polygons_must_not_overlap'
  | 'polygons_must_not_have_gaps'
  | 'must_be_covered_by_dataset'
  | 'must_be_covered_by_feature'
  | 'lines_must_not_have_dangles'
  | 'lines_must_not_self_intersect'
  | 'line_endpoints_must_be_covered_by';

export interface CheckSpec {
  label: string;
  family: ShapeFamily;
  /** label of the second dataset the check reads */
  covering?: string;
  /** ptolemy shrinks the place by the tolerance from both sides */
  measuresWidth?: boolean;
}

export const DATASET_CHECKS: Record<CheckId, CheckSpec> = {
  polygons_must_not_overlap: { label: 'Overlaps', family: 'polygon', measuresWidth: true },
  polygons_must_not_have_gaps: { label: 'Gaps', family: 'polygon', measuresWidth: true },
  must_be_covered_by_dataset: {
    label: 'Areas outside a boundary',
    family: 'polygon',
    covering: 'Boundary dataset',
  },
  must_be_covered_by_feature: {
    label: 'Areas not inside one boundary area',
    family: 'polygon',
    covering: 'Boundary dataset',
  },
  lines_must_not_have_dangles: { label: 'Loose ends', family: 'line' },
  lines_must_not_self_intersect: { label: 'Lines that cross themselves', family: 'line' },
  line_endpoints_must_be_covered_by: {
    label: 'Line ends without a point',
    family: 'line',
    covering: 'Point dataset',
  },
};

export function checksFor(family: ShapeFamily): CheckId[] {
  return (Object.keys(DATASET_CHECKS) as CheckId[]).filter(
    (id) => DATASET_CHECKS[id].family === family,
  );
}

export function shapeFamily(features: BranchFeature[]): ShapeFamily | null {
  const type = features.find((feature) => feature.geometry)?.geometry?.type;
  if (type === 'Polygon' || type === 'MultiPolygon') return 'polygon';
  if (type === 'LineString' || type === 'MultiLineString') return 'line';
  if (type === 'Point' || type === 'MultiPoint') return 'point';
  return null;
}

const UTM_NORTH = 32600;
const UTM_SOUTH = 32700;
const DEGREES_PER_ZONE = 6;
const ZONES = 60;

export function utmCodeAround(collection: GeoJSON.FeatureCollection): number {
  const [west, south, east, north] = bboxOf([collection]);
  const longitude = (west + east) / 2;
  const zone = Math.min(ZONES, Math.floor((longitude + 180) / DEGREES_PER_ZONE) + 1);
  return (south + north < 0 ? UTM_SOUTH : UTM_NORTH) + zone;
}

export interface Violation {
  feature_id: string;
  field: string | null;
  rule: string;
  message: string;
}

async function post<Answer>(path: string, body: unknown): Promise<Answer> {
  const response = await requestOk(path, { method: 'POST', body: JSON.stringify(body) });
  return (await response.json()) as Answer;
}

export interface CheckRequest {
  check: CheckId;
  datasetId: string;
  branchId: string;
  coveringDatasetId: string | null;
  /** meters */
  narrowest: number;
  /** EPSG code of a CRS in meters */
  srid: number;
}

export async function runCheck(request: CheckRequest): Promise<Violation[]> {
  const { covering, measuresWidth } = DATASET_CHECKS[request.check];
  const { id } = await post<{ id: string }>('/checks', {});
  await requestOk(`/checks/${id}/topology-rules`, {
    method: 'POST',
    body: JSON.stringify([
      {
        rule: request.check,
        dataset_id: request.datasetId,
        branch_id: request.branchId,
        covering_dataset_id: covering ? request.coveringDatasetId : null,
        tolerance: measuresWidth ? request.narrowest / 2 : request.narrowest,
        tolerance_srid: request.srid,
      },
    ]),
  });
  return (await post<{ violations: Violation[] }>(`/checks/${id}/run`, {})).violations;
}

export interface QualityReport {
  total_features: number;
  errors: Violation[];
  statistics: { null_geometry_count: number; invalid_geometry_count: number };
}

export async function fetchQualityReport(branchId: string): Promise<QualityReport> {
  return (await (await requestOk(`/branches/${branchId}/quality`)).json()) as QualityReport;
}

export async function repairBrokenShapes(branchId: string): Promise<number> {
  const { features_fixed: fixed } = await post<{ features_fixed: number }>(
    `/branches/${branchId}/repair`,
    {},
  );
  return fixed;
}

export interface AttributeRule {
  id: string;
  name: string;
  rule_type: 'calculation' | 'constraint' | 'validation';
  enabled: boolean;
  batch: boolean;
}

export async function fetchBatchRules(datasetId: string): Promise<AttributeRule[]> {
  const response = await requestOk(`/datasets/${datasetId}/attribute-rules`);
  const rules = (await response.json()) as AttributeRule[];
  return rules.filter((rule) => rule.enabled && rule.batch);
}

export interface RuleError {
  rule_id: string;
  feature_id: string;
  message: string;
  is_exception: boolean;
}

export async function findRuleErrors(branchId: string): Promise<RuleError[]> {
  await post(`/branches/${branchId}/validate`, {});
  return fetchRuleErrors(branchId);
}

export async function fetchRuleErrors(branchId: string): Promise<RuleError[]> {
  const response = await requestOk(`/branches/${branchId}/rule-errors?exceptions=false`);
  return (await response.json()) as RuleError[];
}

export interface CalculationRun {
  updated: number;
  errors: number;
}

export function computeColumns(branchId: string): Promise<CalculationRun> {
  return post<CalculationRun>(`/branches/${branchId}/calculate`, {});
}
