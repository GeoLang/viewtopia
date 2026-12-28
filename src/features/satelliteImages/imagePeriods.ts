import { request, type StartedRasterOp } from '../rasterTools/rasterOps';

export interface ImageCollection {
  id: string;
  title: string;
  cell_size: number;
  measures: string[];
  // radar images have none
  has_clouds: boolean;
  note_for_trends: string | null;
}

export interface ImageMeasure {
  kind: string;
  title: string;
  description: string;
  // band names and numbers, such as (nir - red) / (nir + red)
  formula: string;
  bands: string[];
  least_change: number | null;
  // only an index has one
  value_range: [lowest: number, highest: number] | null;
}

export interface ImageChoices {
  collections: ImageCollection[];
  measures: ImageMeasure[];
  statistics: { kind: string; title: string }[];
}

export type Period = [first: string, last: string];

export type ImageResult = 'period' | 'trend' | 'unusual' | 'filled' | 'season';

export interface ImagePeriodRequest {
  collection: string;
  measure: string;
  // left out for a filled day and a season
  statistic?: string;
  result: ImageResult;
  period: Period;
  compare_with?: Period;
  least_change?: number;
  first_year?: number;
  day?: string;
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
