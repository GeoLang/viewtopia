import { groundDistance, linePart } from './groundLength';

export interface NetworkEdge {
  from: number;
  to: number;
  lengthMeters: number;
  /** from the `from` junction to the `to` junction */
  coordinates: GeoJSON.Position[];
  properties: Record<string, unknown>;
}

export interface LineNetwork {
  junctions: GeoJSON.Position[];
  edges: NetworkEdge[];
}

export const FLOW_DIRECTIONS = ['downstream', 'upstream', 'both'] as const;
export type FlowDirection = (typeof FLOW_DIRECTIONS)[number];

interface NextEdge {
  edge: number;
  junction: number;
}

type NextEdges = Map<number, NextEdge[]>;

function nextEdges({ edges }: LineNetwork, direction: FlowDirection): NextEdges {
  const next: NextEdges = new Map();
  const add = (at: number, step: NextEdge) => {
    const steps = next.get(at);
    if (steps) steps.push(step);
    else next.set(at, [step]);
  };
  edges.forEach(({ from, to }, edge) => {
    if (direction !== 'upstream') add(from, { edge, junction: to });
    if (direction !== 'downstream') add(to, { edge, junction: from });
  });
  return next;
}

interface Arrival {
  junction: number;
  meters: number;
  /** null at a start */
  edge: number | null;
}

class NearestFirst {
  private readonly heap: Arrival[] = [];

  push(arrival: Arrival): void {
    const { heap } = this;
    let index = heap.push(arrival) - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (heap[parent].meters <= arrival.meters) break;
      heap[index] = heap[parent];
      index = parent;
    }
    heap[index] = arrival;
  }

  pop(): Arrival | undefined {
    const { heap } = this;
    const [nearest] = heap;
    const last = heap.pop();
    if (last === undefined || heap.length === 0) return nearest;
    let index = 0;
    while (true) {
      const left = 2 * index + 1;
      if (left >= heap.length) break;
      const right = left + 1;
      const child = right < heap.length && heap[right].meters < heap[left].meters ? right : left;
      if (heap[child].meters >= last.meters) break;
      heap[index] = heap[child];
      index = child;
    }
    heap[index] = last;
    return nearest;
  }
}

function arrivals(network: LineNetwork, starts: number[], next: NextEdges): Map<number, Arrival> {
  const reached = new Map<number, Arrival>();
  const waiting = new NearestFirst();
  for (const junction of starts) waiting.push({ junction, meters: 0, edge: null });
  for (let nearest = waiting.pop(); nearest; nearest = waiting.pop()) {
    if (reached.has(nearest.junction)) continue;
    reached.set(nearest.junction, nearest);
    for (const { edge, junction } of next.get(nearest.junction) ?? []) {
      if (reached.has(junction)) continue;
      waiting.push({ junction, meters: nearest.meters + network.edges[edge].lengthMeters, edge });
    }
  }
  return reached;
}

function lineFeature(
  { coordinates, properties }: NetworkEdge,
  results: Record<string, unknown>,
): GeoJSON.Feature<GeoJSON.LineString> {
  return {
    type: 'Feature',
    geometry: { type: 'LineString', coordinates },
    properties: { ...properties, ...results },
  };
}

const roundMeters = (meters: number) => Math.round(meters * 10) / 10;

export interface NetworkResult {
  lines: GeoJSON.Feature<GeoJSON.LineString>[];
  lengthMeters: number;
}

export interface Trace extends NetworkResult {
  farthestMeters: number;
}

export function traceNetwork(
  network: LineNetwork,
  starts: number[],
  direction: FlowDirection,
): Trace {
  const reached = arrivals(network, starts, nextEdges(network, direction));
  const traced = network.edges.flatMap((edge) => {
    const distances = [
      direction === 'upstream' ? undefined : reached.get(edge.from)?.meters,
      direction === 'downstream' ? undefined : reached.get(edge.to)?.meters,
    ].filter((meters) => meters !== undefined);
    return distances.length === 0 ? [] : [{ edge, startMeters: Math.min(...distances) }];
  });
  return {
    lines: traced.map(({ edge, startMeters }) =>
      lineFeature(edge, {
        length_m: roundMeters(edge.lengthMeters),
        distance_from_start_m: roundMeters(startMeters),
      }),
    ),
    lengthMeters: traced.reduce((sum, { edge }) => sum + edge.lengthMeters, 0),
    farthestMeters: [...reached.values()].reduce((most, { meters }) => Math.max(most, meters), 0),
  };
}

export interface NetworkPath extends NetworkResult {
  steps: { edge: NetworkEdge; isForward: boolean }[];
  /** from the start to the end, against the drawn direction where needed */
  coordinates: GeoJSON.Position[];
}

/** null when the two junctions are not joined. */
export function shortestPath(network: LineNetwork, from: number, to: number): NetworkPath | null {
  const reached = arrivals(network, [from], nextEdges(network, 'both'));
  const end = reached.get(to);
  if (!end) return null;
  const steps: NetworkPath['steps'] = [];
  let at = end;
  while (at.edge !== null) {
    const edge = network.edges[at.edge];
    const isForward = edge.to === at.junction;
    steps.unshift({ edge, isForward });
    at = reached.get(isForward ? edge.from : edge.to)!;
  }
  return {
    steps,
    lines: steps.map(({ edge }) => lineFeature(edge, { length_m: roundMeters(edge.lengthMeters) })),
    lengthMeters: end.meters,
    coordinates: steps.flatMap(({ edge: { coordinates }, isForward }, index) => {
      const ordered = isForward ? coordinates : [...coordinates].reverse();
      return index === 0 ? ordered : ordered.slice(1);
    }),
  };
}

function reachedParts(
  edge: NetworkEdge,
  fromEndMeters: number,
  toEndMeters: number,
): [number, number][] {
  const { lengthMeters } = edge;
  if (fromEndMeters + toEndMeters >= lengthMeters) return [[0, lengthMeters]];
  const parts: [number, number][] = [
    [0, fromEndMeters],
    [lengthMeters - toEndMeters, lengthMeters],
  ];
  return parts.filter(([start, end]) => end > start);
}

/** Lines are cut where the distance along them runs out. */
export function withinDistance(
  network: LineNetwork,
  starts: number[],
  limitMeters: number,
): NetworkResult {
  const reached = arrivals(network, starts, nextEdges(network, 'both'));
  const metersLeftAt = (junction: number) =>
    Math.max(0, limitMeters - (reached.get(junction)?.meters ?? limitMeters));
  const parts = network.edges.flatMap((edge) =>
    reachedParts(edge, metersLeftAt(edge.from), metersLeftAt(edge.to)).map(([start, end]) => ({
      edge: { ...edge, coordinates: linePart(edge.coordinates, start, end) },
      lengthMeters: end - start,
    })),
  );
  return {
    lines: parts.map(({ edge, lengthMeters }) =>
      lineFeature(edge, { length_m: roundMeters(lengthMeters) }),
    ),
    lengthMeters: parts.reduce((sum, part) => sum + part.lengthMeters, 0),
  };
}

export interface SeparateParts extends NetworkResult {
  /** longest first */
  parts: { lineCount: number; lengthMeters: number }[];
}

export function separateParts(network: LineNetwork): SeparateParts {
  const next = nextEdges(network, 'both');
  const groupOfJunction = new Map<number, number>();
  const groups: NetworkEdge[][] = [];
  for (const { from } of network.edges) {
    if (groupOfJunction.has(from)) continue;
    for (const junction of arrivals(network, [from], next).keys()) {
      groupOfJunction.set(junction, groups.length);
    }
    groups.push([]);
  }
  for (const edge of network.edges) groups[groupOfJunction.get(edge.from)!].push(edge);
  const lengthOf = (edges: NetworkEdge[]) => edges.reduce((sum, edge) => sum + edge.lengthMeters, 0);
  const longestFirst = groups
    .map((edges) => ({ edges, lengthMeters: lengthOf(edges) }))
    .sort((a, b) => b.lengthMeters - a.lengthMeters);
  return {
    parts: longestFirst.map(({ edges, lengthMeters }) => ({ lineCount: edges.length, lengthMeters })),
    lines: longestFirst.flatMap(({ edges }, index) =>
      edges.map((edge) =>
        // a number column is shaded as classes, and parts are categories
        lineFeature(edge, { part: `part ${index + 1}`, length_m: roundMeters(edge.lengthMeters) }),
      ),
    ),
    lengthMeters: lengthOf(network.edges),
  };
}

export interface NearestJunction {
  junction: number;
  meters: number;
}

export function nearestJunction(
  { junctions }: LineNetwork,
  position: GeoJSON.Position,
): NearestJunction {
  const [first, ...others] = junctions.map((junction, index) => ({
    junction: index,
    meters: groundDistance(junction, position),
  }));
  return others.reduce((best, candidate) => (candidate.meters < best.meters ? candidate : best), first);
}
