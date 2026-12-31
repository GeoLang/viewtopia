import { HAS_SERVER } from '../lib/deployment';
import { refusalText } from '../offline/backends';
import { offlineFetch } from '../offline/cache';
import { requireOnline } from '../offline/network';

type MatchType = 'exact' | 'prefix' | 'fuzzy';

export interface GeoHit {
  lat: number;
  lng: number;
  label: string;
  type: string;
  matchType: MatchType;
}

interface GeokodeAddress {
  house_number: string | null;
  street: string | null;
  city: string | null;
  state: string | null;
  postcode: string | null;
  country: string | null;
  full: string | null;
}

type GeokodeKind = 'address' | 'place' | 'street' | 'poi' | 'boundary';

interface GeokodeResult {
  name: string | null;
  display_name: string;
  address: GeokodeAddress;
  country_code: string | null;
  lat: number;
  lon: number;
  bbox: [number, number, number, number] | null;
  kind: GeokodeKind;
  osm_type: 'node' | 'way' | 'relation' | null;
  osm_id: number | null;
  osm_key: string | null;
  osm_value: string | null;
  admin_level: number | null;
  population: number | null;
  confidence: number;
  match_type: MatchType;
}

function geokodeLabel(a: GeokodeAddress, fallback: string): string {
  if (a.full) return a.full;
  const parts = [
    [a.house_number, a.street].filter(Boolean).join(' '),
    a.city,
    a.state,
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : fallback;
}

const TYPED_COORDINATES = /^(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)$/;

function typedCoordinates(text: string): GeoHit | null {
  const match = TYPED_COORDINATES.exec(text);
  if (!match) return null;
  const [lat, lng] = [Number(match[1]), Number(match[2])];
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng, label: text, type: 'coordinates', matchType: 'exact' };
}

export async function geocode(query: string, limit = 1): Promise<GeoHit[]> {
  const q = query.trim();
  if (!q) return [];
  const coordinates = typedCoordinates(q);
  if (coordinates) return [coordinates];
  if (!HAS_SERVER) throw new Error('This page has no place search. Type a latitude and a longitude, like 48.85, 2.35.');
  const res = await offlineFetch(`/api/geocode/forward?q=${encodeURIComponent(q)}&limit=${limit}`);
  if (!res.ok) {
    requireOnline('place search');
    throw new Error(refusalText('place search', res.status));
  }
  const data = (await res.json()) as { results?: GeokodeResult[] };
  return (data.results ?? [])
    .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lon))
    .map((r) => ({
      lat: r.lat,
      lng: r.lon,
      label: r.display_name || geokodeLabel(r.address, q),
      type: r.kind,
      matchType: r.match_type,
    }));
}

// geokode refuses a longer batch
const MAXIMUM_BATCH_QUERIES = 100;

export interface AddressPosition {
  lat: number;
  lng: number;
}

/** One position per address, null where geokode has no exact match for it. */
export async function geocodeAddresses(addresses: string[]): Promise<(AddressPosition | null)[]> {
  if (!HAS_SERVER) throw new Error('this page has no address lookup, add columns with latitude and longitude');
  const positions: (AddressPosition | null)[] = [];
  for (let start = 0; start < addresses.length; start += MAXIMUM_BATCH_QUERIES) {
    const response = await fetch('/api/geocode/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        queries: addresses.slice(start, start + MAXIMUM_BATCH_QUERIES),
        limit: 1,
      }),
    });
    if (!response.ok) throw new Error(refusalText('address lookup', response.status));
    const { results } = (await response.json()) as { results: GeokodeResult[][] };
    for (const [hit] of results) {
      // a fuzzy match is another house number, and a street or a city is not the site
      const isTheAddress =
        hit?.match_type === 'exact' && (hit.kind === 'address' || hit.kind === 'poi');
      positions.push(isTheAddress ? { lat: hit.lat, lng: hit.lon } : null);
    }
  }
  return positions;
}
