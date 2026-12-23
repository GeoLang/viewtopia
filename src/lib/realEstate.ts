import { PtolemyRequestError } from '../projects/api';
import { apiHeaders, noticeRefusal } from './apiAuth';
import {
  BRANCH_AUTHOR,
  fetchDatasetAttribution,
  requestOk,
  type CreditedBranch,
} from './branchFeatures';
import { wkbHexToGeojson, geometryCentroid } from './wkb';

const API = '/api/v1';

export interface ParcelRecord {
  id: string;
  apn: string;
  address: string;
  owner: string;
  zoning: string;
  sqft: number;
  properties: Record<string, unknown>;
  geometry: GeoJSON.Geometry | null;
}

interface RawParcel {
  id: string;
  apn: string | null;
  address: string | null;
  owner: string | null;
  zoning: string | null;
  sqft: number | null;
  properties: Record<string, unknown>;
  geometry_wkb_hex: string;
}

export interface CompRecord {
  id: string;
  address: string;
  salePrice: number;
  saleDate: string;
  sqft: number;
  pricePerSqft: number;
  distanceM: number;
  properties: Record<string, unknown>;
}

interface CompsResponse {
  results: Array<{
    id: string;
    address: string | null;
    sale_price: number | null;
    sale_date: string | null;
    sqft: number | null;
    price_per_sqft: number | null;
    distance_m: number;
    properties: Record<string, unknown>;
  }>;
  summary: {
    count: number;
    avg_price: number;
    median_price: number;
    min_price: number;
    max_price: number;
  } | null;
}

async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: apiHeaders(init?.headers),
  });
  if (!res.ok) {
    noticeRefusal(res.status);
    throw new Error(`${path} failed: ${res.status} ${res.statusText}`);
  }
  return res.json() as Promise<T>;
}

// Resolve a branch id from human names so panels don't need hardcoded UUIDs.
export async function discoverBranch(datasetName: string): Promise<CreditedBranch | null> {
  const datasets = await apiJson<Array<{ id: string; name: string }>>('/datasets');
  const ds = datasets.find((d) => d.name === datasetName);
  return ds ? fetchDefaultBranch(ds.id) : null;
}

const DEFAULT_BRANCH = 'main';

export async function fetchDefaultBranch(datasetId: string): Promise<CreditedBranch | null> {
  const branches = await apiJson<Array<{ id: string; name: string }>>(
    `/datasets/${datasetId}/branches`,
  );
  const branch = branches.find((b) => b.name === DEFAULT_BRANCH) ?? branches[0];
  if (!branch) return null;
  return { id: branch.id, datasetIds: [datasetId], attribution: await fetchDatasetAttribution(datasetId) };
}

export async function searchParcels(
  branchId: string,
  searchType: string,
  q: string,
  limit = 10,
): Promise<ParcelRecord[]> {
  const params = new URLSearchParams({
    branch_id: branchId,
    type: searchType,
    q,
    limit: String(limit),
  });
  const raw = await apiJson<RawParcel[]>(`/parcels/search?${params}`);
  return raw.map((r) => ({
    id: r.id,
    apn: r.apn ?? '',
    address: r.address ?? '',
    owner: r.owner ?? '',
    zoning: r.zoning ?? '',
    sqft: r.sqft ?? 0,
    properties: r.properties,
    geometry: r.geometry_wkb_hex ? wkbHexToGeojson(r.geometry_wkb_hex) : null,
  }));
}

export interface CompsQuery {
  lng: number;
  lat: number;
  radiusM: number;
  maxDays: number;
  minSqft?: number;
  maxSqft?: number;
  limit?: number;
}

export async function searchComps(
  branchId: string,
  q: CompsQuery,
): Promise<{ comps: CompRecord[]; summary: CompsResponse['summary'] }> {
  const params = new URLSearchParams({
    branch_id: branchId,
    lng: String(q.lng),
    lat: String(q.lat),
    radius_m: String(q.radiusM),
    max_days: String(q.maxDays),
    limit: String(q.limit ?? 50),
  });
  if (q.minSqft != null) params.set('min_sqft', String(q.minSqft));
  if (q.maxSqft != null) params.set('max_sqft', String(q.maxSqft));

  const data = await apiJson<CompsResponse>(`/comps/search?${params}`);
  const comps = data.results.map((r) => ({
    id: r.id,
    address: r.address ?? '',
    salePrice: r.sale_price ?? 0,
    saleDate: r.sale_date ?? '',
    sqft: r.sqft ?? 0,
    pricePerSqft: r.price_per_sqft ?? 0,
    distanceM: r.distance_m,
    properties: r.properties,
  }));
  return { comps, summary: data.summary };
}

const BAD_REQUEST = 400;

async function editParcels(
  branchId: string,
  edit: 'split' | 'merge',
  body: Record<string, unknown>,
): Promise<string[]> {
  const response = await requestOk(`/branches/${branchId}/parcels/${edit}`, {
    method: 'POST',
    body: JSON.stringify({ ...body, author: BRANCH_AUTHOR }),
  }).catch((reason: unknown) => {
    if (reason instanceof PtolemyRequestError && reason.status === BAD_REQUEST) {
      throw new Error((JSON.parse(reason.responseText) as { error: string }).error);
    }
    throw reason;
  });
  const { parcels } = (await response.json()) as { parcels: { apn: string }[] };
  return parcels.map(({ apn }) => apn);
}

export async function mergeParcels(
  branchId: string,
  parcels: ParcelRecord[],
): Promise<{ newApn: string }> {
  const [newApn] = await editParcels(branchId, 'merge', {
    parcel_ids: parcels.map(({ id }) => id),
  });
  return { newApn };
}

export async function splitParcel(
  branchId: string,
  parcel: ParcelRecord,
  cutLine: GeoJSON.LineString,
): Promise<{ newApns: string[] }> {
  const newApns = await editParcels(branchId, 'split', {
    parcel_id: parcel.id,
    cut_line: cutLine,
  });
  return { newApns };
}

export async function featureCount(branchId: string): Promise<number> {
  const data = await apiJson<{ features: unknown[] }>(`/branches/${branchId}/features`);
  return data.features.length;
}

export function parcelCentroid(parcel: ParcelRecord): [number, number] | null {
  return parcel.geometry ? geometryCentroid(parcel.geometry) : null;
}
