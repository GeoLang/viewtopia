import type { TrackPoint } from '../../lib/trackParsers';
import { latLonPairs, request, type TravelProfile } from '../../lib/travelTime';

type LatLon = [number, number];

export interface DrivenRoad {
  label: string;
  meters: number;
  lines: GeoJSON.Position[][];
}

export interface MatchedTrack {
  meters: number;
  meanMetersFromRoad: number;
  pointsWithoutRoad: number;
  gapCount: number;
  roads: DrivenRoad[];
}

interface MatchAnswer {
  distance_m: number;
  mean_distance_from_road_m: number;
  points_without_road: number;
  gap_count: number;
  roads: { name: string | null; road_class: string; distance_m: number; lines: LatLon[][] }[];
}

function roadLabel(name: string | null, roadClass: string): string {
  return name ?? `Unnamed (${roadClass})`;
}

// 0.1 m, enough for a gps point
const COORDINATE_DECIMALS = 6;

export async function putTrackOnRoads(
  points: TrackPoint[],
  profile: TravelProfile,
): Promise<MatchedTrack> {
  const rounded = (degrees: number) => Number(degrees.toFixed(COORDINATE_DECIMALS));
  const answer = (await request('/api/match', {
    method: 'POST',
    body: JSON.stringify({
      trace: points.map(([lon, lat]) => ({ lat: rounded(lat), lon: rounded(lon) })),
      profile,
    }),
  })) as MatchAnswer;
  return {
    meters: answer.distance_m,
    meanMetersFromRoad: answer.mean_distance_from_road_m,
    pointsWithoutRoad: answer.points_without_road,
    gapCount: answer.gap_count,
    roads: answer.roads.map(({ name, road_class, distance_m, lines }) => ({
      label: roadLabel(name, road_class),
      meters: distance_m,
      lines: lines.map(latLonPairs),
    })),
  };
}

export interface BusyRoad {
  label: string;
  shareOfTrips: number;
  meters: number;
  line: GeoJSON.Position[];
}

export interface BusiestRoads {
  junctions: number;
  sampledStarts: number;
  roads: BusyRoad[];
}

export async function fetchBusiestRoads(profile: TravelProfile): Promise<BusiestRoads> {
  const answer = (await request(`/api/network/busiest-roads?profile=${profile}`)) as {
    junctions: number;
    sampled_starts: number;
    roads: {
      name: string | null;
      road_class: string;
      share_of_trips: number;
      distance_m: number;
      line: LatLon[];
    }[];
  };
  return {
    junctions: answer.junctions,
    sampledStarts: answer.sampled_starts,
    roads: answer.roads.map(({ name, road_class, share_of_trips, distance_m, line }) => ({
      label: roadLabel(name, road_class),
      shareOfTrips: share_of_trips,
      meters: distance_m,
      line: latLonPairs(line),
    })),
  };
}

export interface CutOffPart {
  label: string;
  junctions: number;
  meters: number;
  lines: GeoJSON.Position[][];
}

export interface CutOffRoads {
  mainPartMeters: number;
  partCount: number;
  serviceOnlyPartCount: number;
  cutOffMeters: number;
  parts: CutOffPart[];
}

export async function fetchCutOffRoads(profile: TravelProfile): Promise<CutOffRoads> {
  const answer = (await request(`/api/network/cut-off-roads?profile=${profile}`)) as {
    main_part_m: number;
    part_count: number;
    service_only_part_count: number;
    cut_off_m: number;
    parts: {
      longest_named_road: string | null;
      junctions: number;
      distance_m: number;
      lines: LatLon[][];
    }[];
  };
  return {
    mainPartMeters: answer.main_part_m,
    partCount: answer.part_count,
    serviceOnlyPartCount: answer.service_only_part_count,
    cutOffMeters: answer.cut_off_m,
    parts: answer.parts.map(({ longest_named_road, junctions, distance_m, lines }) => ({
      label: longest_named_road ?? 'Unnamed',
      junctions,
      meters: distance_m,
      lines: lines.map(latLonPairs),
    })),
  };
}
