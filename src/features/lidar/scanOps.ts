import { uploadForm } from '../../lib/uploadForm';
import { request, type RasterOpSummary, type StartedRasterOp } from '../rasterTools/rasterOps';

export interface GroundSettings {
  widest_object: number;
  steepest_slope_percent: number;
}

export type CellStatistic =
  | 'points'
  | 'lowest'
  | 'highest'
  | 'mean'
  | 'standard_deviation'
  | { percentile: number };

export type KeptSide = 'inside' | 'outside';

export type ScanProduct =
  | { kind: 'terrain_model'; ground: GroundSettings; largest_gap: number }
  | { kind: 'surface_model'; largest_gap: number }
  | {
      kind: 'heights';
      statistic: CellStatistic;
      above_ground: boolean;
      ground: GroundSettings;
      largest_gap: number;
    }
  | {
      kind: 'cleaned_scan';
      stray_beyond_deviations: number | null;
      ground: GroundSettings | null;
      kept_classes: number[];
      spacing: number | null;
      colors_from: string | null;
    }
  | {
      kind: 'cut_scan';
      joined_with: string[];
      outline: GeoJSON.MultiPolygon['coordinates'] | null;
      keep: KeptSide;
    };

export interface ScanOpRequest {
  input: string;
  product: ScanProduct;
  cell_size?: number;
  name: string;
}

export interface ScanDescription {
  points: number;
  width_metres: number;
  depth_metres: number;
  spacing_metres: number;
  suggested_cell_size: number;
  crs: string | null;
  no_rasters_because: string | null;
  cleaned: Omit<Extract<RasterOpSummary, { kind: 'cleaned_scan' }>, 'kind'> | null;
}

export interface StoredScan {
  id: string;
  name: string;
}

export async function listScans(): Promise<StoredScan[]> {
  const assets: { id: string; name: string; asset_type: string }[] = await (await request('/assets')).json();
  // a scan that waits for its tiles can be read, and so can one that is too large to draw
  return assets.filter(({ asset_type: type }) => type === 'pointcloud');
}

export async function describeScan(id: string): Promise<ScanDescription> {
  return (await request(`/assets/${id}/scan`)).json();
}

export async function readCleanedScan(id: string): Promise<RasterOpSummary> {
  const { cleaned } = await describeScan(id);
  if (!cleaned) throw new Error('The cleaned scan has no summary.');
  return { kind: 'cleaned_scan', ...cleaned };
}

export async function uploadScan(
  file: File,
  crs: string,
  onProgress: (fraction: number) => void,
): Promise<string> {
  const form = new FormData();
  form.append('name', file.name);
  if (crs) form.append('crs', crs);
  form.append('file', file);
  const { id } = (await uploadForm('/tiles/v1/assets', form, onProgress)) as { id: string };
  return id;
}

export async function startScanOp(body: ScanOpRequest): Promise<StartedRasterOp> {
  return (await request('/scan-ops', { method: 'POST', body: JSON.stringify(body) })).json();
}
