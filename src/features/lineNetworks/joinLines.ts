import { bboxOf, type Frame, frameFor, toMeters } from '../../toolbox/projection';
import { groundLength } from './groundLength';
import type { LineNetwork, NetworkEdge } from './lineNetwork';

export const DEFAULT_JOIN_METERS = 1;

interface SourceLine {
  positions: GeoJSON.Position[];
  /** the same positions in metres */
  planar: GeoJSON.Position[];
  properties: Record<string, unknown>;
}

/** A place where a line is cut, or one of its ends. */
interface Cut {
  /** vertex number plus the fraction of the way to the next vertex */
  along: number;
  junction: number;
}

interface LineEnd {
  planar: GeoJSON.Position;
  junction: number;
}

const positionKey = ([lon, lat]: GeoJSON.Position) => `${lon},${lat}`;

function withoutRepeats(positions: GeoJSON.Position[]): GeoJSON.Position[] {
  return positions.filter(
    (position, index) => index === 0 || positionKey(position) !== positionKey(positions[index - 1]),
  );
}

export function linesOf(geometry: GeoJSON.Geometry | null): GeoJSON.Position[][] {
  if (geometry?.type === 'LineString') return [geometry.coordinates];
  if (geometry?.type === 'MultiLineString') return geometry.coordinates;
  return [];
}

function sourceLines(layer: GeoJSON.FeatureCollection, frame: Frame): SourceLine[] {
  return layer.features.flatMap(({ geometry, properties }) =>
    linesOf(geometry).flatMap((line) => {
      const positions = withoutRepeats(line.map(([lon, lat]) => [lon, lat]));
      if (positions.length < 2) return [];
      const planar = positions.map((position) => toMeters(frame, position));
      return [{ positions, planar, properties: properties ?? {} }];
    }),
  );
}

const distanceBetween = ([ax, ay]: GeoJSON.Position, [bx, by]: GeoJSON.Position) =>
  Math.hypot(ax - bx, ay - by);

class Junctions {
  readonly positions: GeoJSON.Position[] = [];
  private readonly planar: GeoJSON.Position[] = [];
  private readonly byCell = new Map<string, number[]>();
  private readonly byPosition = new Map<string, number>();
  private readonly joinMeters: number;

  constructor(joinMeters: number) {
    this.joinMeters = joinMeters;
  }

  find(position: GeoJSON.Position): number | undefined {
    return this.byPosition.get(positionKey(position));
  }

  /** The junction closer than the join distance, or a new one. */
  at(position: GeoJSON.Position, planar: GeoJSON.Position): number {
    const known = this.find(position);
    if (known !== undefined) return known;
    const junction = this.nearest(planar) ?? this.add(position, planar);
    this.byPosition.set(positionKey(position), junction);
    return junction;
  }

  private cellOf([x, y]: GeoJSON.Position): [number, number] {
    return [Math.floor(x / this.joinMeters), Math.floor(y / this.joinMeters)];
  }

  private nearest(planar: GeoJSON.Position): number | undefined {
    const [column, row] = this.cellOf(planar);
    const around = [-1, 0, 1].flatMap((x) =>
      [-1, 0, 1].flatMap((y) => this.byCell.get(`${column + x},${row + y}`) ?? []),
    );
    return around
      .map((junction) => ({ junction, meters: distanceBetween(this.planar[junction], planar) }))
      .filter(({ meters }) => meters <= this.joinMeters)
      .sort((a, b) => a.meters - b.meters)[0]?.junction;
  }

  private add(position: GeoJSON.Position, planar: GeoJSON.Position): number {
    this.positions.push(position);
    const junction = this.planar.push(planar) - 1;
    const cell = this.cellOf(planar).join();
    this.byCell.set(cell, [...(this.byCell.get(cell) ?? []), junction]);
    return junction;
  }
}

function sharedPositions(lines: SourceLine[]): Set<string> {
  const seen = new Set<string>();
  const shared = new Set<string>();
  for (const position of lines.flatMap(({ positions }) => positions)) {
    const key = positionKey(position);
    if (seen.has(key)) shared.add(key);
    seen.add(key);
  }
  return shared;
}

function firstEndEastOf(ends: LineEnd[], west: number): number {
  let low = 0;
  let high = ends.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (ends[middle].planar[0] < west) low = middle + 1;
    else high = middle;
  }
  return low;
}

function fractionNearest(
  [x, y]: GeoJSON.Position,
  [ax, ay]: GeoJSON.Position,
  [bx, by]: GeoJSON.Position,
): number {
  const fraction = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2);
  return Math.min(1, Math.max(0, fraction));
}

const between = (a: GeoJSON.Position, b: GeoJSON.Position, fraction: number): GeoJSON.Position => [
  a[0] + fraction * (b[0] - a[0]),
  a[1] + fraction * (b[1] - a[1]),
];

function cutsOf(
  { positions, planar }: SourceLine,
  endsFromWest: LineEnd[],
  junctions: Junctions,
  joinMeters: number,
): Cut[] {
  const cuts = positions.flatMap((position, along): Cut[] => {
    const junction = junctions.find(position);
    return junction === undefined ? [] : [{ along, junction }];
  });
  planar.slice(1).forEach((segmentEnd, segment) => {
    const segmentStart = planar[segment];
    const west = Math.min(segmentStart[0], segmentEnd[0]) - joinMeters;
    const east = Math.max(segmentStart[0], segmentEnd[0]) + joinMeters;
    for (
      let index = firstEndEastOf(endsFromWest, west);
      index < endsFromWest.length && endsFromWest[index].planar[0] <= east;
      index++
    ) {
      const end = endsFromWest[index];
      const fraction = fractionNearest(end.planar, segmentStart, segmentEnd);
      const touch = between(segmentStart, segmentEnd, fraction);
      if (distanceBetween(touch, end.planar) <= joinMeters) {
        cuts.push({ along: segment + fraction, junction: end.junction });
      }
    }
  });
  return cuts.sort((a, b) => a.along - b.along);
}

/**
 * Line ends closer than `joinMeters` become one junction, a line end on another
 * line cuts that line, and lines that share a vertex are joined there. Lines
 * that only cross are not joined.
 */
export function joinLines(layer: GeoJSON.FeatureCollection, joinMeters: number): LineNetwork {
  if (!(joinMeters > 0)) throw new Error('The join distance must be more than 0 m.');
  if (!layer.features.some(({ geometry }) => linesOf(geometry).length > 0)) {
    throw new Error('The layer has no lines.');
  }
  const frame = frameFor(bboxOf([layer]));
  const lines = sourceLines(layer, frame);
  const junctions = new Junctions(joinMeters);
  const endsFromWest = lines
    .flatMap(({ positions, planar }): LineEnd[] =>
      [0, positions.length - 1].map((vertex) => ({
        planar: planar[vertex],
        junction: junctions.at(positions[vertex], planar[vertex]),
      })),
    )
    .sort((a, b) => a.planar[0] - b.planar[0]);
  const shared = sharedPositions(lines);
  for (const { positions, planar } of lines) {
    positions.forEach((position, vertex) => {
      if (shared.has(positionKey(position))) junctions.at(position, planar[vertex]);
    });
  }

  const edges = lines.flatMap((line): NetworkEdge[] => {
    const cuts = cutsOf(line, endsFromWest, junctions, joinMeters);
    return cuts.slice(1).flatMap((end, index) => {
      const start = cuts[index];
      const inside = line.positions.slice(Math.floor(start.along) + 1, Math.ceil(end.along));
      const coordinates = withoutRepeats([
        junctions.positions[start.junction],
        ...inside,
        junctions.positions[end.junction],
      ]);
      const lengthMeters = groundLength(coordinates);
      // two cuts at one junction leave a stub no longer than the way there and back
      if (start.junction === end.junction && lengthMeters <= 2 * joinMeters) return [];
      return [
        { from: start.junction, to: end.junction, lengthMeters, coordinates, properties: line.properties },
      ];
    });
  });
  return { junctions: junctions.positions, edges };
}
