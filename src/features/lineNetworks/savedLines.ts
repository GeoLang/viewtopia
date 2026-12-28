import {
  BRANCH_AUTHOR,
  type DatasetRecord,
  fetchBranches,
  fetchBranchFeatures,
  fetchDatasetAttribution,
  fetchDatasets,
  MAX_BRANCH_FEATURES,
  type NamedRecord,
  requestOk,
} from '../../lib/branchFeatures';
import { geojsonToWkbHex } from '../../lib/wkb';
import { groundDistance, groundLength } from './groundLength';
import type { LineNetwork } from './lineNetwork';
import type { Road } from './roads';

export const MAIN_BRANCH = 'main';
const REQUESTS_AT_ONCE = 8;
// ptolemy refuses more
const MAX_NETWORK_LINES = 50_000;
const MAX_ROADS = 500;
const MAX_MEGABYTES = 60;

export interface SavedLinesOptions {
  name: string;
  projectId: string | null;
  attribution: string | undefined;
}

async function readJson<Answer>(path: string): Promise<Answer> {
  return (await (await requestOk(path)).json()) as Answer;
}

function* entriesOf<Item>(items: Item[]): Generator<[number, Item]> {
  yield* items.entries();
}

async function inParallel<Item, Answer>(
  items: Item[],
  run: (item: Item) => Promise<Answer>,
): Promise<Answer[]> {
  const answers = new Array<Answer>(items.length);
  // for...of closes a generator when its body throws, so one failure stops every worker
  const remaining = entriesOf(items);
  const work = async () => {
    for (const [index, item] of remaining) answers[index] = await run(item);
  };
  await Promise.all(Array.from({ length: REQUESTS_AT_ONCE }, work));
  return answers;
}

export async function fetchLineDatasets(): Promise<DatasetRecord[]> {
  return (await fetchDatasets()).filter(({ geometry_type }) => geometry_type === 'line_string');
}

async function saveLines(
  path: string,
  { name, projectId, attribution }: SavedLinesOptions,
  lines: Record<string, unknown>,
): Promise<DatasetRecord> {
  const body = JSON.stringify({
    dataset: { name, created_by: BRANCH_AUTHOR, attribution, project_id: projectId },
    ...lines,
  });
  const megabytes = new Blob([body]).size / 1024 ** 2;
  if (megabytes > MAX_MEGABYTES) {
    throw new Error(`The lines take ${Math.ceil(megabytes)} MB, and ${MAX_MEGABYTES} MB is the most that can be saved.`);
  }
  return (await (await requestOk(path, { method: 'POST', body })).json()) as DatasetRecord;
}

const lineHex = (coordinates: GeoJSON.Position[]) => geojsonToWkbHex({ type: 'LineString', coordinates });

export async function saveNetwork(
  { junctions, edges }: LineNetwork,
  options: SavedLinesOptions,
): Promise<DatasetRecord> {
  if (edges.length > MAX_NETWORK_LINES) {
    throw new Error(
      `The network has ${edges.length.toLocaleString('en')} lines between junctions, and ${MAX_NETWORK_LINES.toLocaleString('en')} is the most that can be saved.`,
    );
  }
  return saveLines('/datasets/network', options, {
    junctions,
    edges: edges.map(({ from, to, lengthMeters, coordinates, properties }) => ({
      from,
      to,
      cost: lengthMeters,
      geometry_wkb_hex: lineHex(coordinates),
      properties,
    })),
  });
}

export interface SavedDataset {
  dataset: DatasetRecord;
  attribution: string | undefined;
}

export interface SavedNetwork extends SavedDataset {
  network: LineNetwork;
  linesOutside: number;
}

interface JunctionRecord {
  id: string;
  geometry: GeoJSON.Point;
}

interface EdgeRecord {
  feature_id: string;
  from_junction: string | null;
  to_junction: string | null;
  enabled: boolean;
}

export async function fetchNetwork(dataset: DatasetRecord): Promise<SavedNetwork | null> {
  const [records, branches, attribution] = await Promise.all([
    readJson<NamedRecord[]>(`/datasets/${dataset.id}/networks`),
    fetchBranches(dataset.id),
    fetchDatasetAttribution(dataset.id),
  ]);
  const branch = branches.find(({ name }) => name === MAIN_BRANCH);
  if (records.length === 0 || !branch) return null;
  if (records.length > 1) {
    throw new Error(`${dataset.name} has ${records.length} networks, and only a dataset with one can be opened here.`);
  }
  const [junctionRecords, edgeRecords, { features, isTruncated }] = await Promise.all([
    readJson<JunctionRecord[]>(`/networks/${records[0].id}/junctions`),
    readJson<EdgeRecord[]>(`/networks/${records[0].id}/edges`),
    fetchBranchFeatures(branch.id),
  ]);
  if (isTruncated) {
    throw new Error(`${dataset.name} has over ${MAX_BRANCH_FEATURES.toLocaleString('en')} lines, which is too many to open here.`);
  }

  const junctions = junctionRecords.map(({ geometry }) => geometry.coordinates);
  const junctionIndex = new Map(junctionRecords.map(({ id }, index) => [id, index]));
  const lines = new Map(features.map((feature) => [feature.id, feature]));
  const edges = edgeRecords.flatMap((record) => {
    const from = junctionIndex.get(record.from_junction ?? '');
    const to = junctionIndex.get(record.to_junction ?? '');
    const line = lines.get(record.feature_id);
    if (!record.enabled || from === undefined || to === undefined) return [];
    if (line?.geometry?.type !== 'LineString') return [];
    lines.delete(record.feature_id);
    const drawn = line.geometry.coordinates;
    const startsAtFrom =
      groundDistance(drawn[0], junctions[from]) <= groundDistance(drawn[0], junctions[to]);
    const coordinates = startsAtFrom ? drawn : [...drawn].reverse();
    return [{ from, to, coordinates, lengthMeters: groundLength(coordinates), properties: line.properties }];
  });
  if (junctions.length === 0) return null;
  return { dataset, attribution, network: { junctions, edges }, linesOutside: lines.size };
}

export async function saveRoads(roads: Road[], options: SavedLinesOptions): Promise<DatasetRecord> {
  if (roads.length > MAX_ROADS) {
    throw new Error(`The layer has ${roads.length} roads, and ${MAX_ROADS} is the most that can be saved.`);
  }
  return saveLines('/datasets/roads', options, {
    roads: roads.map(({ name, coordinates }) => ({ name, geometry_wkb_hex: lineHex(coordinates) })),
  });
}

export interface SavedRoad extends Road {
  id: string;
}

export interface SavedRoads extends SavedDataset {
  roads: SavedRoad[];
}

export async function fetchRoads(dataset: DatasetRecord): Promise<SavedRoads | null> {
  const [routes, attribution] = await Promise.all([
    readJson<(NamedRecord & { total_length: number; geometry: GeoJSON.LineString })[]>(
      `/datasets/${dataset.id}/routes`,
    ),
    fetchDatasetAttribution(dataset.id),
  ]);
  if (routes.length === 0) return null;
  const roads = routes.map(({ id, name, total_length, geometry }) => ({
    id,
    name,
    lengthMeters: total_length,
    coordinates: geometry.coordinates,
  }));
  return { dataset, attribution, roads };
}

export function locateOnRoad(road: SavedRoad, points: GeoJSON.Position[]): Promise<number[]> {
  return inParallel(points, async ([lng, lat]) => {
    const { measure } = await readJson<{ measure: number }>(
      `/routes/${road.id}/locate?lng=${lng}&lat=${lat}`,
    );
    return measure;
  });
}

export interface MeterRange {
  fromMeters: number;
  toMeters: number;
}

export function sectionsOfRoad(road: SavedRoad, ranges: MeterRange[]): Promise<GeoJSON.LineString[]> {
  return inParallel(ranges, ({ fromMeters, toMeters }) =>
    readJson<GeoJSON.LineString>(
      `/routes/${road.id}/subline?from_measure=${fromMeters}&to_measure=${toMeters}`,
    ),
  );
}
