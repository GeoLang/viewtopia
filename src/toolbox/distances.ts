import { bbox as boundsOf, booleanIntersects } from '@turf/turf';
import { geodesicMeters } from './geodesic';
import { WGS84_ECCENTRICITY_SQUARED, WGS84_SEMI_MAJOR_AXIS } from './projection';

type Fc = GeoJSON.FeatureCollection;
type Vector = [number, number, number];

export const MAX_PAIRS = 20000;
export const MAX_CORNER_PAIRS = 1.5e9;

// a straight chord this long is at most 50 cm below the ground
const LONGEST_CHORD_M = 5000;

const CHORDS_PER_BLOCK = 32;
const NUMBERS_PER_CHORD = 6;

interface Block {
  /** x, y, z of the start and of the end of each chord */
  chords: Float64Array;
  middle: Vector;
  radius: number;
}

interface Shape {
  number: number;
  name: string | null;
  feature: GeoJSON.Feature;
  bounds: number[];
  chordCount: number;
  blocks: Block[];
}

function onEllipsoid([longitude, latitude]: GeoJSON.Position): Vector {
  const [lambda, phi] = [longitude, latitude].map((degrees) => (degrees * Math.PI) / 180);
  const eastWestRadius =
    WGS84_SEMI_MAJOR_AXIS / Math.sqrt(1 - WGS84_ECCENTRICITY_SQUARED * Math.sin(phi) ** 2);
  return [
    eastWestRadius * Math.cos(phi) * Math.cos(lambda),
    eastWestRadius * Math.cos(phi) * Math.sin(lambda),
    eastWestRadius * (1 - WGS84_ECCENTRICITY_SQUARED) * Math.sin(phi),
  ];
}

function positionOf([x, y, z]: Vector): GeoJSON.Position {
  // Bowring 1976, exact to less than a millimetre a few hundred metres below the ground
  const axisRatio = Math.sqrt(1 - WGS84_ECCENTRICITY_SQUARED);
  const fromAxis = Math.hypot(x, y);
  const reducedLatitude = Math.atan2(z, fromAxis * axisRatio);
  const latitude = Math.atan2(
    z +
      (WGS84_ECCENTRICITY_SQUARED / axisRatio) *
        WGS84_SEMI_MAJOR_AXIS *
        Math.sin(reducedLatitude) ** 3,
    fromAxis - WGS84_ECCENTRICITY_SQUARED * WGS84_SEMI_MAJOR_AXIS * Math.cos(reducedLatitude) ** 3,
  );
  return [Math.atan2(y, x), latitude].map((angle) => (angle * 180) / Math.PI);
}

function between(start: Vector, end: Vector, fraction: number): Vector {
  return start.map((value, axis) => value + fraction * (end[axis] - value)) as Vector;
}

function linesOf(geometry: GeoJSON.Geometry): GeoJSON.Position[][] {
  switch (geometry.type) {
    case 'Point':
      return [[geometry.coordinates]];
    case 'MultiPoint':
      return geometry.coordinates.map((position) => [position]);
    case 'LineString':
      return [geometry.coordinates];
    case 'MultiLineString':
    case 'Polygon':
      return geometry.coordinates;
    case 'MultiPolygon':
      return geometry.coordinates.flat();
    case 'GeometryCollection':
      return geometry.geometries.flatMap(linesOf);
  }
}

function chordsOf(line: GeoJSON.Position[]): number[] {
  const vertices = line.map(onEllipsoid);
  // a point is a chord without length
  if (vertices.length === 1) return [...vertices[0], ...vertices[0]];
  return vertices.slice(1).flatMap((end, index) => {
    const start = vertices[index];
    const pieces = Math.max(1, Math.ceil(distanceBetween(start, end) / LONGEST_CHORD_M));
    const stops = Array.from({ length: pieces + 1 }, (_, piece) =>
      piece === 0 || piece === pieces
        ? [start, end][piece / pieces]
        : onEllipsoid(positionOf(between(start, end, piece / pieces))),
    );
    return stops.slice(1).flatMap((stop, piece) => [...stops[piece], ...stop]);
  });
}

function distanceBetween(a: Vector, b: Vector): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function blocksOf(numbers: number[]): Block[] {
  const blocks: Block[] = [];
  const size = CHORDS_PER_BLOCK * NUMBERS_PER_CHORD;
  for (let start = 0; start < numbers.length; start += size) {
    const chords = Float64Array.from(numbers.slice(start, start + size));
    const middle: Vector = [0, 0, 0];
    chords.forEach((value, index) => {
      middle[index % 3] += (value * 3) / chords.length;
    });
    let radius = 0;
    for (let index = 0; index < chords.length; index += 3) {
      radius = Math.max(
        radius,
        distanceBetween(middle, [chords[index], chords[index + 1], chords[index + 2]]),
      );
    }
    blocks.push({ chords, middle, radius });
  }
  return blocks;
}

function shapesOf({ features }: Fc): Shape[] {
  return features.flatMap((feature, index) => {
    const lines = feature.geometry ? linesOf(feature.geometry).filter((line) => line.length > 0) : [];
    if (lines.length === 0) return [];
    const numbers = lines.flatMap(chordsOf);
    const { name } = feature.properties ?? {};
    return [
      {
        number: index + 1,
        name: name === undefined || name === null ? null : String(name),
        feature,
        bounds: boundsOf(feature),
        chordCount: numbers.length / NUMBERS_PER_CHORD,
        blocks: blocksOf(numbers),
      },
    ];
  });
}

interface ChordPoint {
  squaredMeters: number;
  /** where the vertex starts in its chords */
  vertex: number;
  chord: number;
  fraction: number;
}

// two chords that do not cross are closest at an end of one of them
function closestToEnds(ends: Float64Array, chords: Float64Array, limit: number): ChordPoint | null {
  let squaredMeters = limit;
  let closest: Omit<ChordPoint, 'squaredMeters'> | null = null;
  for (let vertex = 0; vertex < ends.length; vertex += 3) {
    const x = ends[vertex];
    const y = ends[vertex + 1];
    const z = ends[vertex + 2];
    for (let chord = 0; chord < chords.length; chord += NUMBERS_PER_CHORD) {
      const startX = chords[chord];
      const startY = chords[chord + 1];
      const startZ = chords[chord + 2];
      const alongX = chords[chord + 3] - startX;
      const alongY = chords[chord + 4] - startY;
      const alongZ = chords[chord + 5] - startZ;
      const squaredLength = alongX * alongX + alongY * alongY + alongZ * alongZ;
      let fraction = 0;
      if (squaredLength > 0) {
        fraction =
          ((x - startX) * alongX + (y - startY) * alongY + (z - startZ) * alongZ) / squaredLength;
        fraction = Math.min(1, Math.max(0, fraction));
      }
      const offsetX = x - startX - fraction * alongX;
      const offsetY = y - startY - fraction * alongY;
      const offsetZ = z - startZ - fraction * alongZ;
      const squared = offsetX * offsetX + offsetY * offsetY + offsetZ * offsetZ;
      if (squared < squaredMeters) {
        squaredMeters = squared;
        closest = { vertex, chord, fraction };
      }
    }
  }
  return closest && { squaredMeters, ...closest };
}

function placesOf(ends: Float64Array, chords: Float64Array, point: ChordPoint): [Vector, Vector] {
  const vector = (numbers: Float64Array, start: number) =>
    [...numbers.subarray(start, start + 3)] as Vector;
  return [
    vector(ends, point.vertex),
    between(vector(chords, point.chord), vector(chords, point.chord + 3), point.fraction),
  ];
}

function closestPlaces(from: Shape, to: Shape): [Vector, Vector] {
  const blockPairs = from.blocks
    .flatMap((a) =>
      to.blocks.map((b) => {
        const middles = distanceBetween(a.middle, b.middle);
        return { a, b, atLeast: middles - a.radius - b.radius };
      }),
    )
    .sort((left, right) => left.atLeast - right.atLeast);
  let squaredMeters = Number.POSITIVE_INFINITY;
  let places: [Vector, Vector] | null = null;
  for (const { a, b, atLeast } of blockPairs) {
    if (atLeast > 0 && atLeast ** 2 >= squaredMeters) break;
    const fromEnds = closestToEnds(a.chords, b.chords, squaredMeters);
    if (fromEnds) {
      squaredMeters = fromEnds.squaredMeters;
      places = placesOf(a.chords, b.chords, fromEnds);
    }
    const toEnds = closestToEnds(b.chords, a.chords, squaredMeters);
    if (toEnds) {
      squaredMeters = toEnds.squaredMeters;
      const [onTo, onFrom] = placesOf(b.chords, a.chords, toEnds);
      places = [onFrom, onTo];
    }
  }
  if (!places) throw new Error('a feature has a coordinate that is not a number');
  return places;
}

function overlaps(a: number[], b: number[]): boolean {
  return a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
}

function shortestLine(from: Shape, to: Shape): { meters: number; line: GeoJSON.Position[] | null } {
  if (overlaps(from.bounds, to.bounds) && booleanIntersects(from.feature, to.feature)) {
    return { meters: 0, line: null };
  }
  const line = closestPlaces(from, to).map(positionOf);
  return { meters: geodesicMeters(line[0], line[1]), line };
}

function pairsOf(from: Shape[], to: Shape[] | null): [Shape, Shape][] {
  if (to) return from.flatMap((shape): [Shape, Shape][] => to.map((other) => [shape, other]));
  return from.flatMap((shape, index): [Shape, Shape][] =>
    from.slice(index + 1).map((other) => [shape, other]),
  );
}

function checkSize(from: Shape[], to: Shape[] | null): void {
  const pairCount = to ? from.length * to.length : (from.length * (from.length - 1)) / 2;
  if (pairCount > MAX_PAIRS) {
    throw new Error(
      `that is ${pairCount} pairs and the limit is ${MAX_PAIRS}: 200 features in one layer, or two layers of 100 and 200`,
    );
  }
  const chordCount = (shapes: Shape[]) =>
    shapes.reduce((count, shape) => count + shape.chordCount, 0);
  const cornerPairs = chordCount(from) * chordCount(to ?? from) * (to ? 1 : 0.5);
  if (cornerPairs > MAX_CORNER_PAIRS) {
    throw new Error('the shapes have too many corners to compare, simplify the layers first');
  }
}

export function featureDistances(a: Fc, b: Fc | null): Fc {
  const from = shapesOf(a);
  const to = b ? shapesOf(b) : null;
  checkSize(from, to);
  const rows = pairsOf(from, to).map(([first, second]) => {
    const { meters, line } = shortestLine(first, second);
    return {
      type: 'Feature',
      // features that touch have no line between them
      geometry: line ? { type: 'LineString', coordinates: line } : null,
      properties: {
        from_feature: first.number,
        from: first.name,
        to_feature: second.number,
        to: second.name,
        distance_m: Math.round(meters * 100) / 100,
      },
    } as GeoJSON.Feature;
  });
  return { type: 'FeatureCollection', features: rows };
}
