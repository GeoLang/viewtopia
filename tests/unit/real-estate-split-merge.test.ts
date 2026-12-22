import * as turf from '@turf/turf';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mergeParcels, splitParcel, type ParcelRecord } from '../../src/lib/realEstate';

const SQUARE_METRES_PER_SQUARE_FOOT = 0.09290304;
const SQUARE_METRES_PER_ACRE = 4046.8564224;

function square(west: number, east: number): GeoJSON.Polygon {
  return turf.bboxPolygon([west, 43.65, east, 43.651]).geometry;
}

function parcel(apn: string, geometry: GeoJSON.Polygon, extra: Record<string, unknown>): ParcelRecord {
  const properties = { apn, address: `${apn} King St`, owner: 'Ada', zoning: 'R2', ...extra };
  return {
    id: `id-${apn}`,
    apn,
    address: properties.address,
    owner: properties.owner,
    zoning: properties.zoning,
    sqft: 0,
    properties,
    geometry,
  };
}

const CUT: GeoJSON.LineString = {
  type: 'LineString',
  coordinates: [[-79.379, 43.64], [-79.379, 43.66]],
};

function stubPtolemy(pieces: GeoJSON.Geometry[] = []) {
  const fetchStub = vi.fn(async (url: string, _init?: RequestInit) =>
    Response.json(url.endsWith('/split') ? { features: pieces.map((geometry) => ({ geometry })) } : {}),
  );
  vi.stubGlobal('fetch', fetchStub);
  return () => {
    const commit = fetchStub.mock.calls.find(([url]) => url.endsWith('/commit'));
    const operations = JSON.parse(String(commit?.[1]?.body)).operations as Array<{
      type: string;
      properties: Record<string, unknown>;
    }>;
    return operations.filter((op) => op.type === 'insert').map((op) => op.properties);
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('splitting a parcel', () => {
  it('keeps every attribute and measures each piece', async () => {
    const west = square(-79.38, -79.379);
    const east = square(-79.379, -79.376);
    const inserted = stubPtolemy([west, east]);

    await splitParcel(
      'branch',
      parcel('10', square(-79.38, -79.376), {
        assessed_value: 850000,
        heritage: { listed: true },
        sqft: 1,
        acres: 1,
        lng: 0,
        lat: 0,
      }),
      CUT,
    );

    const pieces = inserted();
    expect(pieces.map((piece) => piece.apn)).toEqual(['10-1', '10-2']);
    for (const [index, geometry] of [west, east].entries()) {
      const area = turf.area(geometry);
      expect(pieces[index]).toMatchObject({
        assessed_value: 850000,
        heritage: { listed: true },
        owner: 'Ada',
        split_from: '10',
      });
      expect(pieces[index].sqft).toBeCloseTo(area / SQUARE_METRES_PER_SQUARE_FOOT, 3);
      expect(pieces[index].acres).toBeCloseTo(area / SQUARE_METRES_PER_ACRE, 6);
      expect(turf.booleanPointInPolygon([pieces[index].lng, pieces[index].lat] as [number, number], geometry)).toBe(
        true,
      );
    }
  });

  it('adds no area to a parcel that has none', async () => {
    const inserted = stubPtolemy([square(-79.38, -79.379), square(-79.379, -79.376)]);

    await splitParcel('branch', parcel('10', square(-79.38, -79.376), {}), CUT);

    expect(inserted()[0]).not.toHaveProperty('sqft');
    expect(inserted()[0]).not.toHaveProperty('acres');
  });
});

describe('merging parcels', () => {
  it('keeps the attributes of both, the first one winning, and measures the union', async () => {
    const inserted = stubPtolemy();

    await mergeParcels('branch', [
      parcel('10', square(-79.38, -79.379), { assessed_value: 1, sqft: 1 }),
      parcel('11', square(-79.379, -79.376), { assessed_value: 2, sqft: 1, flood_zone: 'AE' }),
    ]);

    const [merged] = inserted();
    expect(merged).toMatchObject({
      apn: '10-M',
      address: '10 King St',
      assessed_value: 1,
      flood_zone: 'AE',
      merged_from: ['10', '11'],
    });
    const area = turf.area(square(-79.38, -79.376));
    expect(merged.sqft as number).toBeCloseTo(area / SQUARE_METRES_PER_SQUARE_FOOT, 0);
    expect(merged).not.toHaveProperty('acres');
  });
});
