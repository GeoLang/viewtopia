import { request, type StartedRasterOp } from '../rasterTools/rasterOps';

export interface ImageCollection {
  id: string;
  title: string;
  cell_size: number;
  measures: string[];
}

export interface ImageMeasure {
  kind: string;
  title: string;
  description: string;
  // band names and numbers, such as (nir - red) / (nir + red)
  formula: string;
  bands: string[];
  least_change: number | null;
}

export interface ImageChoices {
  collections: ImageCollection[];
  measures: ImageMeasure[];
  statistics: { kind: string; title: string }[];
}

export type Period = [first: string, last: string];

export interface ImagePeriodRequest {
  collection: string;
  measure: string;
  statistic: string;
  period: Period;
  compare_with?: Period;
  least_change?: number;
  region: [west: number, south: number, east: number, north: number];
  cell_size?: number;
  most_cloud_percent: number;
}

export async function listImageChoices(): Promise<ImageChoices> {
  return (await request('/image-periods')).json();
}

export async function startImagePeriod(body: ImagePeriodRequest): Promise<StartedRasterOp> {
  return (await request('/image-periods', { method: 'POST', body: JSON.stringify(body) })).json();
}
