import type { LayerBounds } from '../../hooks/agentLayerBounds';
import { apiHeaders, noticeRefusal } from '../../lib/apiAuth';
import { withTileKey } from '../../lib/tiletopiaAssets';
import { uploadForm } from '../../lib/uploadForm';
import { isUnreachableStatus, unreachableMessage } from '../../offline/backends';
import { saveDownloadedFile } from '../coordination/api';

// nginx rewrites /tiles/ to tiletopia's /api/
const API = '/tiles/v1';
const FORBIDDEN = 403;
const JOB_HAS_ENDED = 409;
const NO_RESPONSE = 0;

export type LonLat = [longitude: number, latitude: number];

export interface NumberSetting {
  title: string;
  type: 'number' | 'integer';
  minimum?: number;
  maximum?: number;
  default?: number;
  'x-unit'?: string;
}

export interface RasterOpSetting {
  title: string;
  type: 'number' | 'integer' | 'string' | 'array' | 'object';
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  minLength?: number;
  maxLength?: number;
  enum?: string[];
  default?: number | string;
  'x-unit'?: string;
  'x-pick'?: 'point' | 'raster' | 'polygons' | 'features' | 'class_features';
  'x-values'?: 'elevation' | 'raster' | 'classes';
  items?: {
    type: string;
    'x-pick'?: 'point' | 'raster';
    properties?: Record<string, NumberSetting>;
  };
}

export interface RasterOp {
  kind: string;
  title: string;
  description: string;
  'x-input': 'elevation' | 'cost' | 'raster' | 'classes';
  'x-output': 'raster' | 'features';
  'x-one-band': boolean;
  'x-metres': boolean;
  // it takes no cell_size beside its settings
  'x-sets-cells': boolean;
  properties: Record<string, RasterOpSetting>;
  required: string[];
}

export interface RasterOpRequest {
  input: 'terrain' | { asset: string };
  op: { kind: string } & Record<string, unknown>;
  region?: [west: number, south: number, east: number, north: number];
  cell_size?: number;
  metres_per_height_unit?: number;
  name: string;
}

export interface StartedRasterOp {
  id: string;
  name: string;
  asset_type: 'imagery' | 'geojson' | 'pointcloud';
  tile_key: string;
  job_id: string;
  // only a run on satellite images downloads files as a job
  download_bytes?: number;
}

export interface RasterOpJob {
  status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
  progress: number;
  error: string | null;
}

export interface GroundPoints {
  points: number;
  found_by_the_filter: boolean;
}

interface BandValues {
  lowest: number;
  highest: number;
  mean: number;
}

export interface SurfaceQuality {
  points: number;
  averaged_points: number;
  leave_one_out: { points: number; root_mean_square_error: number; mean_error: number };
  variogram: {
    model: string;
    nugget: number;
    sill: number;
    range: number;
    lags: { distance: number; semivariance: number; pairs: number }[];
    line: [distance: number, semivariance: number][];
  } | null;
}

export interface ImagesOfPeriod {
  period: [first: string, last: string];
  found: number;
  too_cloudy: number;
  used: number;
  days: string[];
  fewest_per_cell: number;
  most_per_cell: number;
  square_metres_without_image: number;
}

export interface ImageSummary {
  // the period first, then the one it is compared with
  images: ImagesOfPeriod[];
  change: { least_change: number; fell_square_metres: number; rose_square_metres: number } | null;
  trend?: {
    first_year: number;
    last_year: number;
    fell_square_metres: number;
    rose_square_metres: number;
    not_significant_square_metres: number;
    too_few_years_square_metres: number;
  };
  unusual?: { first_year: number; deviations: number; below_square_metres: number; above_square_metres: number };
  filled?: { day: string; filled_square_metres: number; empty_square_metres: number };
  season?: { without_season_square_metres: number };
  credit: string;
}

export interface RasterOpReport {
  kind: 'report';
  values: { name: string; value: number; unit: string }[];
  notes: string[];
}

export interface ClassStatistics {
  value: number;
  square_metres: number;
  mean: number;
  lowest: number;
  highest: number;
  standard_deviation: number;
  sum: number;
}

export interface ClassArea {
  value: number;
  name?: string;
  square_metres: number;
  // as the tiles are drawn
  color?: string;
}

export interface TrainingReport {
  // samples are cells, or objects. The share is null when no example of the class could be left out of the training
  classes: { name: string; examples: number; samples: number; right_share: number | null }[];
  right_share: number | null;
  notes: string[];
}

export interface AccuracyReport {
  kind: 'accuracy';
  right_share: number;
  kappa: number | null;
  cells: number;
  places: number;
  classes: { name: string; checked: number; mapped: number; precision: number | null; recall: number | null }[];
  // a row for each class of the check places, a column for each of the map
  table: number[][];
  notes: string[];
}

export interface ClassesSummary {
  kind: 'classes';
  areas: ClassArea[];
  other_square_metres: number;
  training?: TrainingReport;
}

export interface ObjectsSummary {
  kind: 'objects';
  count: number;
  areas: ClassArea[];
  training: TrainingReport | null;
}

export type RasterOpSummary =
  | RasterOpReport
  | { kind: 'buildings'; count: number; square_metres: number; notes: string[] }
  | ClassesSummary
  | AccuracyReport
  | ObjectsSummary
  // a band without any value is null
  | ({
      kind: 'values';
      bands: (BandValues | null)[];
      band_names?: string[];
      ground?: GroundPoints;
      surface?: SurfaceQuality;
    } & Partial<ImageSummary>)
  // net is fill minus cut
  | {
      kind: 'height_change';
      cut_cubic_metres: number;
      fill_cubic_metres: number;
      net_cubic_metres: number;
      lowered_square_metres: number;
      raised_square_metres: number;
      unchanged_square_metres: number;
      lowest: number;
      highest: number;
    }
  | { kind: 'class_statistics'; classes: ClassStatistics[] }
  | {
      kind: 'scene';
      cell_size: number;
      columns: number;
      rows: number;
      share_of_scene: number;
      // of a radar image, one for each band
      polarisations: string[] | null;
    }
  | {
      kind: 'features';
      count: number;
      length_metres: number | null;
      cost: number | null;
      walking_seconds: number | null;
    }
  | {
      kind: 'cleaned_scan';
      points_read: number;
      points_written: number;
      stray_points: number | null;
      ground_points: number | null;
      colored_points: number | null;
      notes: string[];
    };

export class RasterToolError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly finestCellSize: number | null = null,
  ) {
    super(message);
  }
}

function reasonForStatus(status: number): string {
  if (status === FORBIDDEN) return 'Your account may not run raster tools. It needs the editor role.';
  if (isUnreachableStatus(status)) return unreachableMessage('tiletopia', status);
  return `The server answered HTTP ${status}.`;
}

export async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(`${API}${path}`, { ...init, headers: apiHeaders() }).catch(() => null);
  if (!response) throw new RasterToolError(unreachableMessage('tiletopia', NO_RESPONSE), NO_RESPONSE);
  noticeRefusal(response.status);
  if (response.ok) return response;
  const body: { error?: string; finest_cell_size?: number } | null = await response.json().catch(() => null);
  throw new RasterToolError(
    body?.error ?? reasonForStatus(response.status),
    response.status,
    body?.finest_cell_size ?? null,
  );
}

export async function listRasterOps(): Promise<RasterOp[]> {
  const { ops } = await (await request('/raster-ops')).json();
  return ops;
}

export async function uploadRaster(file: File, onProgress: (fraction: number) => void): Promise<string> {
  const form = new FormData();
  form.append('name', file.name);
  // tiletopia turns a raster with one band into terrain tiles without this
  form.append('asset_type', 'imagery');
  form.append('file', file);
  const { id } = (await uploadForm(`${API}/assets`, form, onProgress)) as { id: string };
  return id;
}

export async function startRasterOp(body: RasterOpRequest): Promise<StartedRasterOp> {
  return (await request('/raster-ops', { method: 'POST', body: JSON.stringify(body) })).json();
}

export type SurfaceMethod = 'kriging' | 'kriging_variance' | 'inverse_distance' | 'spline';

export interface SurfaceRequest {
  points: [longitude: number, latitude: number, value: number][];
  method: SurfaceMethod;
  cell_size?: number;
  name: string;
}

export async function startSurface(body: SurfaceRequest): Promise<StartedRasterOp> {
  return (await request('/surfaces', { method: 'POST', body: JSON.stringify(body) })).json();
}

export async function readRasterOpJob(jobId: string): Promise<RasterOpJob> {
  return (await request(`/jobs/${jobId}`)).json();
}

export async function cancelRasterOpJob(jobId: string): Promise<void> {
  try {
    await request(`/jobs/${jobId}/cancel`, { method: 'POST' });
  } catch (failure) {
    if (!(failure instanceof RasterToolError) || failure.status !== JOB_HAS_ENDED) throw failure;
  }
}

export interface RasterTileJson {
  bounds: LayerBounds;
  summary?: RasterOpSummary;
}

export async function readRasterTileJson(assetId: string): Promise<RasterTileJson> {
  return (await request(`/assets/${assetId}/imagery/tilejson.json`)).json();
}

export async function readFeatureSummary(assetId: string): Promise<RasterOpSummary> {
  return (await request(`/assets/${assetId}/documents/summary.json`)).json();
}

export function rasterTilesUrl({ id, tile_key: tileKey }: StartedRasterOp): string {
  return withTileKey(`${API}/assets/${id}/imagery/{z}/{x}/{y}.png`, tileKey);
}

export function featuresUrl({ id, tile_key: tileKey }: StartedRasterOp): string {
  return withTileKey(`${API}/assets/${id}/documents/doc.geojson`, tileKey);
}

export async function hasFeatures(started: StartedRasterOp): Promise<boolean> {
  const { features } = await (await request(`/assets/${started.id}/documents/doc.geojson`)).json();
  return features.length > 0;
}

const RESULT_FILES = {
  imagery: { path: 'raster.tif', extension: 'tif' },
  geojson: { path: 'documents/doc.geojson', extension: 'geojson' },
  pointcloud: { path: 'scan.laz', extension: 'laz' },
};

export async function downloadRasterOpResult({ id, name, asset_type: assetType }: StartedRasterOp): Promise<void> {
  const file = RESULT_FILES[assetType];
  const response = await request(`/assets/${id}/${file.path}`);
  saveDownloadedFile({ name: `${name}.${file.extension}`, blob: await response.blob() });
}
