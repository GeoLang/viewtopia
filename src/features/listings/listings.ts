import { bboxPolygon } from '../../actions/bbox';
import { requestOk } from '../../lib/branchFeatures';
import { addGeoJsonLayer, removeGeoJsonLayer } from '../../lib/mapLayers';
import type { Bbox } from '../../lib/terrainAnalysis';
import { getViewBounds } from '../../lib/viewBounds';

export interface DatasetListing {
  id: string;
  name: string;
  description: string;
  license: string;
  license_url: string;
  attribution: string;
  version: string;
  published_at: string;
  coverage: Bbox;
  feature_count: number;
  geometry_type: string;
  visibility: 'public' | 'private';
  branch_id: string;
  changed_since_version: boolean;
}

function wrappedLongitude(longitude: number): number {
  return ((((longitude + 180) % 360) + 360) % 360) - 180;
}

function mapViewBox(): Bbox {
  const { west, south, east, north } = getViewBounds();
  if (east - west >= 360) return [-180, south, 180, north];
  return [wrappedLongitude(west), south, wrappedLongitude(east), north];
}

// ptolemy lowers a larger limit to 200
export const MAXIMUM_LISTINGS = 200;

export async function searchListings(words: string, { inView }: { inView: boolean }): Promise<DatasetListing[]> {
  const parameters = new URLSearchParams({ q: words, limit: String(MAXIMUM_LISTINGS) });
  if (inView) parameters.set('bbox', mapViewBox().join(','));
  const response = await requestOk(`/catalog/search?${parameters}`);
  return (await response.json()) as DatasetListing[];
}

export function webLink(url: string): string | undefined {
  if (!URL.canParse(url)) return undefined;
  return ['http:', 'https:'].includes(new URL(url).protocol) ? url : undefined;
}

const COVERAGE_LAYER_ID = 'dataset-coverage';

export function showCoverage(listing: DatasetListing): void {
  addGeoJsonLayer(COVERAGE_LAYER_ID, bboxPolygon(listing.coverage), {
    name: `Coverage of ${listing.name}`,
    color: '#fab005',
    filled: false,
    lineWidth: 2,
  });
}

export function hideCoverage(): void {
  removeGeoJsonLayer(COVERAGE_LAYER_ID);
}
