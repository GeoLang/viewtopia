import { describe, expect, it } from 'vitest';
import { groundLength, linePart } from '../../src/features/lineNetworks/groundLength';
import { joinLines } from '../../src/features/lineNetworks/joinLines';
import {
  type LineNetwork,
  nearestJunction,
  separateParts,
  shortestPath,
  traceNetwork,
  withinDistance,
} from '../../src/features/lineNetworks/lineNetwork';
import { parseRanges, roadsOfLayer } from '../../src/features/lineNetworks/roads';

// one thousandth of a degree at the equator on WGS84
const EAST = 111.3195;
const NORTH = 110.5743;

type Line = [name: string, coordinates: GeoJSON.Position[]];

function layer(lines: Line[]): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: lines.map(([name, coordinates]) => ({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates },
      properties: { name },
    })),
  };
}

const MAINS: Line[] = [
  ['main', [[0, 0], [0.002, 0]]],
  ['feeder', [[0.001, 0.001], [0.001, 0]]],
  ['outlet', [[0.002, 0], [0.003, 0]]],
  ['crossing', [[0.0015, -0.0005], [0.0015, 0.0005]]],
  ['far', [[0.01, 0.01], [0.011, 0.01]]],
];

const mains = joinLines(layer(MAINS), 1);
const at = (network: LineNetwork, lon: number, lat: number) => nearestJunction(network, [lon, lat]).junction;
const names = (lines: GeoJSON.Feature[]) => lines.map(({ properties }) => properties!.name);

describe('joining lines into a network', () => {
  it('cuts a line where another one ends on it, and leaves lines that only cross apart', () => {
    expect(names(traceNetwork(mains, [at(mains, 0, 0)], 'both').lines)).toEqual([
      'main',
      'main',
      'feeder',
      'outlet',
    ]);
    expect(mains.edges.filter(({ properties }) => properties.name === 'main')).toHaveLength(2);
    expect(mains.edges.filter(({ properties }) => properties.name === 'crossing')).toHaveLength(1);
  });

  it('joins ends with a gap shorter than the join distance only', () => {
    // the gap is 0.00002 degrees, 2.2 m
    const gap = layer([
      ['west', [[0, 0], [0.001, 0]]],
      ['east', [[0.00102, 0], [0.002, 0]]],
    ]);
    expect(separateParts(joinLines(gap, 3)).parts).toHaveLength(1);
    expect(separateParts(joinLines(gap, 1)).parts).toHaveLength(2);
  });

  it('joins a line that stops short of the middle of another', () => {
    const short = layer([
      ['main', [[0, 0], [0.002, 0]]],
      ['feeder', [[0.001, 0.001], [0.001, 0.00001]]],
    ]);
    const network = joinLines(short, 2);
    expect(separateParts(network).parts).toHaveLength(1);
    expect(network.edges).toHaveLength(3);
  });

  it('joins lines at a vertex they share', () => {
    const cross = layer([
      ['road', [[0, 0], [0.001, 0], [0.002, 0]]],
      ['street', [[0.001, -0.001], [0.001, 0], [0.001, 0.001]]],
    ]);
    const network = joinLines(cross, 1);
    expect(network.edges).toHaveLength(4);
    expect(network.junctions).toHaveLength(5);
  });

  it('reads every part of a multi line and refuses a layer without lines', () => {
    const multi: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'MultiLineString', coordinates: [[[0, 0], [0.001, 0]], [[0.001, 0], [0.002, 0]]] },
          properties: {},
        },
      ],
    };
    expect(joinLines(multi, 1).edges).toHaveLength(2);
    expect(() => joinLines(layer([]), 1)).toThrow('no lines');
  });
});

describe('questions about a network', () => {
  it('traces with and against the drawn direction', () => {
    const downstream = traceNetwork(mains, [at(mains, 0.001, 0.001)], 'downstream');
    expect(names(downstream.lines).sort()).toEqual(['feeder', 'main', 'outlet']);
    expect(downstream.lengthMeters).toBeCloseTo(NORTH + 2 * EAST, 2);
    expect(downstream.farthestMeters).toBeCloseTo(NORTH + 2 * EAST, 2);

    const upstream = traceNetwork(mains, [at(mains, 0.002, 0)], 'upstream');
    expect(names(upstream.lines).sort()).toEqual(['feeder', 'main', 'main']);
    expect(upstream.lengthMeters).toBeCloseTo(NORTH + 2 * EAST, 2);
  });

  it('takes the shorter of two ways and orders its coordinates from the start', () => {
    const ring = joinLines(
      layer([
        ['short', [[0.002, 0], [0, 0]]],
        ['long', [[0, 0], [0, 0.002], [0.002, 0.002], [0.002, 0]]],
        ['tail', [[0.002, 0], [0.003, 0]]],
      ]),
      1,
    );
    const path = shortestPath(ring, at(ring, 0, 0), at(ring, 0.003, 0))!;
    expect(names(path.lines)).toEqual(['short', 'tail']);
    expect(path.lengthMeters).toBeCloseTo(3 * EAST, 2);
    expect(path.coordinates).toEqual([[0, 0], [0.002, 0], [0.003, 0]]);
  });

  it('has no path between parts that are not joined', () => {
    expect(shortestPath(mains, at(mains, 0, 0), at(mains, 0.011, 0.01))).toBeNull();
  });

  it('cuts each line where the distance runs out', () => {
    const reach = withinDistance(mains, [at(mains, 0, 0)], 1.5 * EAST);
    expect(names(reach.lines).sort()).toEqual(['feeder', 'main', 'main']);
    expect(reach.lengthMeters).toBeCloseTo(2 * EAST, 2);
    const farthestEast = Math.max(
      ...reach.lines.flatMap(({ geometry }) => geometry.coordinates.map(([lon]) => lon)),
    );
    expect(farthestEast).toBeCloseTo(0.0015, 7);
    const feeder = reach.lines.find(({ properties }) => properties!.name === 'feeder')!;
    expect(groundLength(feeder.geometry.coordinates)).toBeCloseTo(0.5 * EAST, 2);
  });

  it('leaves out the middle of a line reached from both ends', () => {
    const one = joinLines(layer([['main', [[0, 0], [0.003, 0]]]]), 1);
    const reach = withinDistance(one, [0, 1], EAST);
    expect(reach.lines).toHaveLength(2);
    expect(reach.lengthMeters).toBeCloseTo(2 * EAST, 2);
  });

  it('lists the separate parts, longest first', () => {
    const { parts, lines } = separateParts(mains);
    expect(parts.map(({ lineCount }) => lineCount)).toEqual([4, 1, 1]);
    expect(parts[0].lengthMeters).toBeCloseTo(3 * EAST + NORTH, 2);
    expect(lines.find(({ properties }) => properties!.name === 'far')!.properties!.part).toBe('part 2');
  });

  it('agrees with a plain search on a grid of streets', () => {
    const side = 12;
    const streets = Array.from({ length: side }, (_, row) =>
      Array.from({ length: side - 1 }, (__, column): Line[] => [
        [`e${row}-${column}`, [[column * 0.001, row * 0.001], [(column + 1) * 0.001, row * 0.001]]],
        [`n${row}-${column}`, [[row * 0.001, column * 0.001], [row * 0.001, (column + 1) * 0.001]]],
      ]).flat(),
    ).flat();
    const grid = joinLines(layer(streets), 1);
    expect(grid.junctions).toHaveLength(side * side);
    const far = (side - 1) * 0.001;
    const path = shortestPath(grid, at(grid, 0, 0), at(grid, far, far))!;
    expect(path.steps).toHaveLength(2 * (side - 1));
    expect(path.lengthMeters).toBeCloseTo((side - 1) * (EAST + NORTH), 0);
  });
});

describe('distances through a tangle of long and short lines', () => {
  it('are the shortest ones to every junction', () => {
    const side = 7;
    const shift = (row: number, column: number) => 0.0004 * Math.sin(row * 12.9 + column * 78.2);
    const corner = (row: number, column: number): GeoJSON.Position => [
      column * 0.001 + shift(row, column),
      row * 0.001 + shift(column, row + 3),
    ];
    const streets = Array.from({ length: side * side }, (_, index): Line[] => {
      const [row, column] = [Math.floor(index / side), index % side];
      const detour: GeoJSON.Position = [(column + 0.5) * 0.001, (row + ((index * 7) % 5)) * 0.001 + 0.0003];
      return [
        ...(column + 1 < side ? [[`e${index}`, [corner(row, column), detour, corner(row, column + 1)]] as Line] : []),
        ...(row + 1 < side ? [[`n${index}`, [corner(row, column), corner(row + 1, column)]] as Line] : []),
      ];
    }).flat();
    const network = joinLines(layer(streets), 0.01);

    const shortest = network.junctions.map((_, junction) => (junction === 0 ? 0 : Number.POSITIVE_INFINITY));
    for (const _ of network.junctions) {
      for (const { from, to, lengthMeters } of network.edges) {
        shortest[to] = Math.min(shortest[to], shortest[from] + lengthMeters);
        shortest[from] = Math.min(shortest[from], shortest[to] + lengthMeters);
      }
    }
    expect(network.junctions.length).toBeGreaterThanOrEqual(side * side);
    shortest.forEach((meters, junction) => {
      expect(shortestPath(network, 0, junction)!.lengthMeters).toBeCloseTo(meters, 6);
    });
  });
});

describe('part of a line', () => {
  const line = [[0, 0], [0.001, 0], [0.003, 0]];
  it('keeps the vertices between its ends', () => {
    const part = linePart(line, 0.5 * EAST, 2 * EAST);
    expect(part).toHaveLength(3);
    expect(part[0][0]).toBeCloseTo(0.0005, 8);
    expect(part[2][0]).toBeCloseTo(0.002, 8);
  });
  it('is one place when both distances are equal', () => {
    expect(linePart(line, 2 * EAST, 2 * EAST)[0][0]).toBeCloseTo(0.002, 8);
    expect(linePart(line, 0, 0)[0]).toEqual([0, 0]);
  });
});

describe('roads of a layer', () => {
  const options = { nameColumn: 'name', layerName: 'Roads', joinMeters: 1, startsAtOtherEnd: false };
  const pieces: Line[] = [
    ['A1', [[0.001, 0], [0.002, 0]]],
    ['A1', [[0, 0], [0.001, 0]]],
    ['A1', [[0.003, 0], [0.002, 0]]],
    ['B2', [[0, 0.01], [0.001, 0.01]]],
    ['B2', [[0.005, 0.01], [0.006, 0.01]]],
  ];

  it('joins the pieces of each name and starts where most of them start', () => {
    const { roads, notOneLine } = roadsOfLayer(layer(pieces), options);
    expect(notOneLine).toEqual(['B2']);
    expect(roads).toHaveLength(1);
    expect(roads[0].coordinates).toEqual([[0, 0], [0.001, 0], [0.002, 0], [0.003, 0]]);
    expect(roads[0].lengthMeters).toBeCloseTo(3 * EAST, 2);
  });

  it('starts at the other end when asked', () => {
    const { roads } = roadsOfLayer(layer(pieces), { ...options, startsAtOtherEnd: true });
    expect(roads[0].coordinates[0]).toEqual([0.003, 0]);
  });

  it('leaves out a road with a branch', () => {
    const branched = layer([
      ['A1', [[0, 0], [0.002, 0]]],
      ['A1', [[0.001, 0], [0.001, 0.001]]],
    ]);
    expect(roadsOfLayer(branched, options)).toEqual({ roads: [], notOneLine: ['A1'] });
  });
});

describe('typed km', () => {
  it('reads positions, ranges and labels', () => {
    expect(parseRanges('2.4\n\n2.4-3.1, cracks\n 5 to 6 new sign')).toEqual([
      { fromKm: 2.4, toKm: null, label: '' },
      { fromKm: 2.4, toKm: 3.1, label: 'cracks' },
      { fromKm: 5, toKm: 6, label: 'new sign' },
    ]);
  });
  it.each(['2,5', 'km 3', '3-2', '2.4-3,1'])('refuses %s', (text) => {
    expect(() => parseRanges(text)).toThrow(text);
  });
});
