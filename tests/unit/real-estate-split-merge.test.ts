import { afterEach, describe, expect, it, vi } from 'vitest';
import { mergeParcels, splitParcel, type ParcelRecord } from '../../src/lib/realEstate';

function parcel(apn: string): ParcelRecord {
  return {
    id: `id-${apn}`,
    apn,
    address: '',
    owner: '',
    zoning: '',
    sqft: 0,
    properties: { apn },
    geometry: null,
  };
}

const CUT: GeoJSON.LineString = {
  type: 'LineString',
  coordinates: [[-79.379, 43.64], [-79.379, 43.66]],
};

function stubPtolemy(status: number, answer: unknown) {
  const fetchStub = vi.fn(async (_url: string, _init?: RequestInit) =>
    Response.json(answer, { status }),
  );
  vi.stubGlobal('fetch', fetchStub);
  return () =>
    fetchStub.mock.calls.map(([url, init]) => ({ url, body: JSON.parse(String(init?.body)) }));
}

afterEach(() => vi.unstubAllGlobals());

describe('splitting a parcel', () => {
  it('sends the parcel and the cut line to ptolemy in one request', async () => {
    const requests = stubPtolemy(201, {
      parcels: [{ id: 'a', apn: '10-1' }, { id: 'b', apn: '10-2' }],
    });

    expect(await splitParcel('branch', parcel('10'), CUT)).toEqual({ newApns: ['10-1', '10-2'] });
    expect(requests()).toEqual([
      {
        url: '/api/v1/branches/branch/parcels/split',
        body: { parcel_id: 'id-10', cut_line: CUT, author: 'viewtopia' },
      },
    ]);
  });

  it('fails with the reason ptolemy gives', async () => {
    const error = 'the cut line does not cross parcel 10 from side to side';
    stubPtolemy(400, { error });
    await expect(splitParcel('branch', parcel('10'), CUT)).rejects.toThrow(new Error(error));
  });
});

describe('merging parcels', () => {
  it('sends the parcels to ptolemy in the order selected', async () => {
    const requests = stubPtolemy(201, { parcels: [{ id: 'a', apn: '10-M' }] });

    expect(await mergeParcels('branch', [parcel('10'), parcel('11')])).toEqual({ newApn: '10-M' });
    expect(requests()).toEqual([
      {
        url: '/api/v1/branches/branch/parcels/merge',
        body: { parcel_ids: ['id-10', 'id-11'], author: 'viewtopia' },
      },
    ]);
  });
});
