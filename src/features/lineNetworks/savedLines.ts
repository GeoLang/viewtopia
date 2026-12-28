import {
  commitFeatureInserts,
  createBranch,
  createDataset,
  type DatasetRecord,
  type FeatureInsert,
  fetchBranches,
  fetchBranchFeatures,
  fetchDatasetAttribution,
  fetchDatasets,
  MAX_BRANCH_FEATURES,
  type NamedRecord,
  requestOk,
} from '../../lib/branchFeatures';
import { randomUuid } from '../../lib/randomUuid';
import { geojsonToWkbHex } from '../../lib/wkb';
import { attachDataset } from '../../projects/api';
import { groundDistance, groundLength } from './groundLength';
import type { LineNetwork } from './lineNetwork';
import type { Road } from './roads';

const MAIN_BRANCH = 'main';
// ptolemy saves a junction, an edge or a road per request, and has no request for several
const REQUESTS_AT_ONCE = 8;
export const MAX_NETWORK_LINES = 5_000;
export const MAX_ROADS = 500;
// ptolemy refuses a request body over 2 MB, and a position is 32 characters of it
const POSITIONS_PER_COMMIT = 20_000;

export interface SaveProgress {
  saved: number;
  total: number;
}

export interface SavedLinesOptions {
  name: string;
  /** the open project, whose members can then read the lines */
  projectId: string | null;
  attribution: string | undefined;
  onProgress: (progress: SaveProgress) => void;
}

async function readJson<Answer>(path: string): Promise<Answer> {
  return (await (await requestOk(path)).json()) as Answer;
}

function post(path: string, body: unknown): Promise<Response> {
  return requestOk(path, { method: 'POST', body: JSON.stringify(body) });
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

async function createLineDataset({
  name,
  projectId,
  attribution,
}: SavedLinesOptions): Promise<DatasetRecord> {
  const dataset = await createDataset(name, 'linestring');
  if (attribution) {
    await requestOk(`/datasets/${dataset.id}/metadata`, {
      method: 'PUT',
      body: JSON.stringify({ description: '', attribution }),
    });
  }
  if (projectId) await attachDataset(dataset.id, projectId);
  return dataset;
}

function commitBatches(inserts: FeatureInsert[]): FeatureInsert[][] {
  const batches: FeatureInsert[][] = [];
  let positionCount = POSITIONS_PER_COMMIT;
  for (const insert of inserts) {
    const added = (insert.geometry as GeoJSON.LineString).coordinates.length;
    if (positionCount + added > POSITIONS_PER_COMMIT) {
      batches.push([]);
      positionCount = 0;
    }
    batches.at(-1)!.push(insert);
    positionCount += added;
  }
  return batches;
}

export async function saveNetwork(
  network: LineNetwork,
  options: SavedLinesOptions,
): Promise<DatasetRecord> {
  if (network.edges.length > MAX_NETWORK_LINES) {
    throw new Error(
      `The network has ${network.edges.length.toLocaleString('en')} lines between junctions, and ${MAX_NETWORK_LINES.toLocaleString('en')} is the most that can be saved.`,
    );
  }
  const dataset = await createLineDataset(options);
  const branch = await createBranch(dataset.id, MAIN_BRANCH);
  const inserts = network.edges.map(({ coordinates, properties }): FeatureInsert => ({
    id: randomUuid(),
    properties,
    geometry: { type: 'LineString', coordinates },
  }));
  for (const batch of commitBatches(inserts)) {
    await commitFeatureInserts(branch.id, batch, `add ${options.name}`);
  }

  const total = network.junctions.length + network.edges.length;
  let saved = 0;
  const count = () => options.onProgress({ saved: ++saved, total });
  const created = await post(`/datasets/${dataset.id}/networks`, { name: options.name });
  const { id: networkId } = (await created.json()) as NamedRecord;
  const junctionIds = await inParallel(network.junctions, async ([lng, lat]) => {
    const response = await post(`/networks/${networkId}/junctions`, { lng, lat });
    count();
    return ((await response.json()) as { id: string }).id;
  });
  const lines = network.edges.map((edge, index) => ({ edge, featureId: inserts[index].id }));
  await inParallel(lines, async ({ edge, featureId }) => {
    await post(`/networks/${networkId}/edges`, {
      feature_id: featureId,
      from_junction: junctionIds[edge.from],
      to_junction: junctionIds[edge.to],
      cost: edge.lengthMeters,
    });
    count();
  });
  return dataset;
}

export interface SavedDataset {
  dataset: DatasetRecord;
  attribution: string | undefined;
}

export interface SavedNetwork extends SavedDataset {
  network: LineNetwork;
  /** lines of the dataset without a junction at both ends in the network */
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

/** null when the dataset has no network. */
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
  const dataset = await createLineDataset(options);
  let saved = 0;
  await inParallel(roads, async ({ name, coordinates }) => {
    await post(`/datasets/${dataset.id}/routes`, {
      name,
      geometry_wkb_hex: geojsonToWkbHex({ type: 'LineString', coordinates }),
    });
    options.onProgress({ saved: ++saved, total: roads.length });
  });
  return dataset;
}

export interface SavedRoad extends Road {
  id: string;
}

export interface SavedRoads extends SavedDataset {
  roads: SavedRoad[];
}

/** null when the dataset has no roads. */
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

/** Metres from the start of the road to the place on it nearest to each point. */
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
