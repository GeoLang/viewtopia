/**
 * Runs the real vendored wasm module (initSync over the file bytes), so these
 * tests break when the artifact and the wrappers drift apart. Every wrapper
 * projects to meters and back, so the assertions are in degrees but the
 * parameters are metric.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { initSync } from '../../src/toolbox/wasm/topoi_wasm';
import {
  bboxOf,
  distanceWarning,
  frameFor,
  projectFc,
  unprojectFc,
} from '../../src/toolbox/projection';
import { areasToLines, collect, explode } from '../../src/toolbox/multipart';
import {
  topoiBuffer,
  topoiCentroid,
  topoiClipRect,
  topoiConcaveHull,
  topoiConvexHull,
  topoiCutAreas,
  topoiDissolve,
  topoiExtendLine,
  topoiGrid,
  topoiLinesToAreas,
  topoiMakeValid,
  topoiOrthogonalize,
  topoiOverlay,
  topoiParallelLines,
  topoiPairOverlaps,
  topoiPointsAlongLines,
  topoiRepairAreas,
  topoiRepairLines,
  topoiReshape,
  topoiSimplify,
  topoiSpatialJoin,
  topoiSplitLines,
  topoiSquareBuffer,
  topoiTriangulation,
  topoiTrimLine,
  topoiValidate,
  topoiVoronoi,
} from '../../src/toolbox/topoi';

beforeAll(() => {
  // vitest rewrites import.meta.url under jsdom, so resolve from the repo root
  const wasmPath = join(process.cwd(), 'src/toolbox/wasm/topoi_wasm_bg.wasm');
  initSync({ module: readFileSync(wasmPath) });
});

// the published series for the length of a degree on WGS84 is exact to about 4e-7 of the length
function metresPerDegree(latitude: number): { lat: number; lon: number } {
  const angle = (latitude * Math.PI) / 180;
  return {
    lat: 111132.954 - 559.822 * Math.cos(2 * angle) + 1.175 * Math.cos(4 * angle),
    lon: 111412.84 * Math.cos(angle) - 93.5 * Math.cos(3 * angle) + 0.118 * Math.cos(5 * angle),
  };
}

function fc(features: GeoJSON.Feature[]): GeoJSON.FeatureCollection {
  return { type: 'FeatureCollection', features };
}

function point(x: number, y: number, properties: GeoJSON.GeoJsonProperties = {}): GeoJSON.Feature {
  return { type: 'Feature', properties, geometry: { type: 'Point', coordinates: [x, y] } };
}

function polygon(
  ring: [number, number][],
  properties: GeoJSON.GeoJsonProperties = {},
): GeoJSON.Feature {
  return { type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [ring] } };
}

function box(
  w: number,
  s: number,
  e: number,
  n: number,
  properties: GeoJSON.GeoJsonProperties = {},
): GeoJSON.Feature {
  return polygon(
    [
      [w, s],
      [e, s],
      [e, n],
      [w, n],
      [w, s],
    ],
    properties,
  );
}

/** every coordinate pair of a collection, in document order */
function allCoords(collection: GeoJSON.FeatureCollection): number[][] {
  const out: number[][] = [];
  const walk = (c: unknown) => {
    const arr = c as unknown[];
    if (typeof arr[0] === 'number') out.push(arr as number[]);
    else for (const inner of arr) walk(inner);
  };
  const geom = (g: GeoJSON.Geometry) => {
    if (g.type === 'GeometryCollection') g.geometries.forEach(geom);
    else walk(g.coordinates);
  };
  for (const f of collection.features) if (f.geometry) geom(f.geometry);
  return out;
}

function extent(collection: GeoJSON.FeatureCollection) {
  const [minX, minY, maxX, maxY] = bboxOf([collection]);
  return { lon: maxX - minX, lat: maxY - minY, minX, minY, maxX, maxY };
}

describe('cuts and square corners', () => {
  it('buffers a square by whole metres and keeps four corners', () => {
    const side = 0.001;
    const square = fc([box(7, 46.5, 7 + side, 46.5 + side, { plot: 'a' })]);
    const buffered = topoiSquareBuffer(square, 10);

    const { lat, lon } = metresPerDegree(46.5 + side / 2);
    expect(allCoords(buffered)).toHaveLength(5);
    expect(buffered.features[0].properties).toEqual({ plot: 'a' });
    expect((extent(buffered).lon - side) * lon).toBeCloseTo(20, 3);
    expect((extent(buffered).lat - side) * lat).toBeCloseTo(20, 3);
  });

  it('cuts one of two areas with a line and keeps the columns of both', () => {
    const areas = fc([box(7, 46, 7.01, 46.01, { plot: 'a' }), box(7.02, 46, 7.03, 46.01, { plot: 'b' })]);
    const line: GeoJSON.Feature = {
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: [[7.004, 45.99], [7.004, 46.02]] },
    };
    const cut = topoiCutAreas(areas, fc([line]));

    expect(cut.features.map((feature) => feature.properties?.plot)).toEqual(['a', 'a', 'b']);
    const widths = cut.features.map((feature) => extent(fc([feature])).lon).sort();
    expect(widths[0]).toBeCloseTo(0.004, 9);
    expect(widths[1]).toBeCloseTo(0.006, 9);
    expect(widths[2]).toBeCloseTo(0.01, 9);
  });
});

describe('the metric frame', () => {
  const mixed = fc([
    point(7.1, 45.2, { a: 1 }),
    {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: [
          [7, 45],
          [7.3, 45.4],
        ],
      },
    },
    {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [7, 45],
            [7.4, 45],
            [7.4, 45.4],
            [7, 45.4],
            [7, 45],
          ],
          [
            [7.1, 45.1],
            [7.2, 45.1],
            [7.2, 45.2],
            [7.1, 45.1],
          ],
        ],
      },
    },
    {
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'GeometryCollection',
        geometries: [
          { type: 'Point', coordinates: [7.25, 45.25] },
          {
            type: 'MultiPolygon',
            coordinates: [
              [
                [
                  [7, 45],
                  [7.1, 45],
                  [7.1, 45.1],
                  [7, 45],
                ],
              ],
            ],
          },
        ],
      },
    },
  ]);

  it('projects and unprojects back to the same degrees', () => {
    const frame = frameFor(bboxOf([mixed]));
    const round = unprojectFc(projectFc(mixed, frame), frame);

    const before = allCoords(mixed);
    const after = allCoords(round);
    expect(after).toHaveLength(before.length);
    for (let i = 0; i < before.length; i++) {
      expect(Math.abs(after[i][0] - before[i][0])).toBeLessThan(1e-9);
      expect(Math.abs(after[i][1] - before[i][1])).toBeLessThan(1e-9);
    }
    // the frame is centred on the inputs, so the origin lands inside them
    expect(frame.lon0).toBeCloseTo(7.2, 6);
    expect(frame.lat0).toBeCloseTo(45.2, 6);
  });

  it('keeps a third ordinate untouched', () => {
    const withZ = fc([
      { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [7, 45, 321] } },
    ]);
    const frame = frameFor(bboxOf([withZ]));
    expect(allCoords(unprojectFc(projectFc(withZ, frame), frame))[0][2]).toBe(321);
  });

  it('makes a buffer distance mean meters, not degrees', () => {
    const buffered = topoiBuffer(fc([point(7, 45)]), 1000, 16);
    const { lon, lat } = extent(buffered);

    // a 1000 m radius spans 2000 m north to south whatever the latitude
    const degree = metresPerDegree(45);
    expect(lat * degree.lat).toBeCloseTo(2000, 2);
    // and the same 2000 m is more degrees of longitude than of latitude, by the
    // ratio of the two scales (~1/cos 45)
    expect(lon / lat).toBeCloseTo(1 / Math.cos(Math.PI / 4), 1);
    expect(lon * degree.lon).toBeCloseTo(2000, 2);
  });
});

describe('a layer spanning many degrees of latitude', () => {
  const TORONTO = 43.65;
  const IQALUIT = 63.75;

  it('buffers each feature by the distance at its own latitude', () => {
    const buffered = topoiBuffer(fc([point(-79.38, TORONTO), point(-68.52, IQALUIT)]), 1000, 16);

    // 2000 m over the length of a degree of longitude at each latitude
    const [toronto, iqaluit] = buffered.features.map((feature) => extent(fc([feature])).lon);
    expect(toronto).toBeCloseTo(0.024790, 6);
    expect(iqaluit).toBeCloseTo(0.040512, 6);
  });

  it('simplifies each feature by the tolerance at its own latitude', () => {
    // the middle vertex is 0.0007 degrees east of the line: 56 m at Toronto, 34 m at Iqaluit
    const bentLine = (latitude: number): GeoJSON.Feature => ({
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'LineString',
        coordinates: [
          [-75, latitude],
          [-74.9993, latitude + 0.05],
          [-75, latitude + 0.1],
        ],
      },
    });
    // one frame at the middle latitude makes both 46 m
    const simplified = topoiSimplify(fc([bentLine(TORONTO), bentLine(IQALUIT)]), 40);

    const vertexCounts = simplified.features.map(
      (feature) => (feature.geometry as GeoJSON.LineString).coordinates.length,
    );
    expect(vertexCounts).toEqual([3, 2]);
  });

  it('warns once one frame is over one percent off', () => {
    expect(distanceWarning([[-80, TORONTO, -68, IQALUIT]])).toContain('up to 25% off');
    expect(distanceWarning([[-79.6, 43.6, -79.1, 43.9]])).toBeNull();
    expect(distanceWarning([])).toBeNull();
  });
});

describe('geometry tools', () => {
  it('buffer keeps properties and a negative distance erodes', () => {
    const grown = topoiBuffer(fc([box(7, 45, 7.1, 45.1, { name: 'plot', id: 3 })]), 500, 8);
    expect(grown.features).toHaveLength(1);
    expect(grown.features[0].properties).toEqual({ name: 'plot', id: 3 });
    const before = extent(fc([box(7, 45, 7.1, 45.1)]));
    const after = extent(grown);
    expect(after.minX).toBeLessThan(before.minX);
    expect(after.maxY).toBeGreaterThan(before.maxY);

    const eroded = topoiBuffer(fc([box(7, 45, 7.1, 45.1, { name: 'plot' })]), -1000, 8);
    expect(eroded.features).toHaveLength(1);
    expect(eroded.features[0].properties).toEqual({ name: 'plot' });
    expect(extent(eroded).minX).toBeGreaterThan(before.minX);

    // eroding past its own width leaves nothing, and the feature is dropped
    expect(topoiBuffer(fc([box(7, 45, 7.001, 45.001)]), -5000, 8).features).toHaveLength(0);
  });

  it('centroid replaces each geometry with its middle, properties intact', () => {
    const out = topoiCentroid(fc([box(7, 45, 7.1, 45.1, { k: 'z' })]));
    expect(out.features[0].geometry.type).toBe('Point');
    expect(out.features[0].properties).toEqual({ k: 'z' });
    const [x, y] = (out.features[0].geometry as GeoJSON.Point).coordinates;
    expect(x).toBeCloseTo(7.05, 9);
    expect(y).toBeCloseTo(45.05, 9);
  });

  it('convex hull wraps every coordinate in the collection into one polygon', () => {
    const out = topoiConvexHull(fc([point(7, 45), point(7.1, 45), point(7.05, 45.1), point(7.05, 45.02)]));
    expect(out.features).toHaveLength(1);
    const ring = (out.features[0].geometry as GeoJSON.Polygon).coordinates[0];
    // the interior point is not a vertex of the hull
    expect(ring).toHaveLength(4);
    expect(ring[0]).toEqual(ring[ring.length - 1]);
  });

  it('simplify drops vertices inside the tolerance and keeps the corners', () => {
    const nearlyStraight = polygon(
      [
        [7, 45],
        [7.05, 45.000001],
        [7.1, 45],
        [7.1, 45.1],
        [7, 45.1],
        [7, 45],
      ],
      { k: 1 },
    );
    const out = topoiSimplify(fc([nearlyStraight]), 50);
    const ring = (out.features[0].geometry as GeoJSON.Polygon).coordinates[0];
    expect(ring).toHaveLength(5);
    expect(out.features[0].properties).toEqual({ k: 1 });
  });

  it('explode splits multi-part features and copies their properties', () => {
    const source = fc([
      {
        type: 'Feature',
        properties: { name: 'islands' },
        geometry: {
          type: 'MultiPolygon',
          coordinates: [
            [
              [
                [7, 45],
                [7.1, 45],
                [7.1, 45.1],
                [7, 45],
              ],
            ],
            [
              [
                [8, 45],
                [8.1, 45],
                [8.1, 45.1],
                [8, 45],
              ],
            ],
          ],
        },
      },
      point(9, 45, { name: 'single' }),
    ]);
    const out = explode(source);
    expect(out.features).toHaveLength(3);
    expect(out.features.map((f) => f.geometry?.type)).toEqual(['Polygon', 'Polygon', 'Point']);
    expect(out.features[0].properties).toEqual({ name: 'islands' });
    expect(out.features[1].properties).toEqual({ name: 'islands' });
  });

  it('collect merges one geometry type into a single multi-part feature', () => {
    const out = collect(fc([point(7, 45, { first: true }), point(8, 46, { first: false })]));
    expect(out.features).toHaveLength(1);
    const geometry = out.features[0].geometry as GeoJSON.MultiPoint;
    expect(geometry.type).toBe('MultiPoint');
    expect(geometry.coordinates).toEqual([
      [7, 45],
      [8, 46],
    ]);
    expect(out.features[0].properties).toEqual({ first: true });

    expect(() => collect(fc([point(7, 45), box(7, 45, 8, 46)]))).toThrow(
      /one geometry type, got Point, Polygon/,
    );
  });
});

function line(coordinates: number[][], properties: GeoJSON.GeoJsonProperties = {}): GeoJSON.Feature {
  return { type: 'Feature', properties, geometry: { type: 'LineString', coordinates } };
}

describe('line tools', () => {
  // the cosine of 60 degrees is a half, so 0.01 degrees of longitude are 558 m there
  const eastwards = line([[10, 60], [10.01, 60]], { name: 'E6' });
  // 0.01 degrees of latitude are 1111 m
  const northwards = line([[-79, 43], [-79, 43.01]], { name: '400' });

  it('puts points at metres on the ground, each line at its own latitude', () => {
    const points = topoiPointsAlongLines(fc([eastwards, northwards]), 500);

    expect(points.features.map((feature) => feature.properties)).toEqual([
      { name: 'E6', along_m: 0 },
      { name: 'E6', along_m: 500 },
      { name: '400', along_m: 0 },
      { name: '400', along_m: 500 },
      { name: '400', along_m: 1000 },
    ]);
    const [, east, , , north] = allCoords(points);
    expect(east[0]).toBeCloseTo(10 + 500 / metresPerDegree(60).lon, 7);
    expect(north[1]).toBeCloseTo(43 + 1000 / metresPerDegree(43.005).lat, 7);
  });

  it('cuts a line into pieces that meet, the last one shorter', () => {
    const pieces = topoiSplitLines(fc([northwards]), 500);

    const positions = pieces.features.map((feature) => feature.properties);
    expect(positions.map((p) => p?.from_m)).toEqual([0, 500, 1000]);
    expect(positions[2]?.to_m).toBeCloseTo(0.01 * metresPerDegree(43.005).lat, 3);
    const [first, second] = pieces.features.map(
      (feature) => (feature.geometry as GeoJSON.LineString).coordinates,
    );
    expect(first[1]).toEqual(second[0]);
  });

  it('draws a parallel line on the left, and on the right for a negative distance', () => {
    const [left, right] = [100, -100].map((distance) =>
      allCoords(topoiParallelLines(fc([eastwards]), distance)),
    );
    expect(left[0][1]).toBeCloseTo(60 + 100 / metresPerDegree(60).lat, 9);
    expect(right[0][1]).toBeCloseTo(60 - 100 / metresPerDegree(60).lat, 9);
    expect(left[1][0]).toBeCloseTo(10.01, 9);
  });

  it('says which feature is not a line', () => {
    const mixed = fc([eastwards, box(7, 45, 7.1, 45.1)]);
    expect(() => topoiPointsAlongLines(mixed, 100)).toThrow(/feature 2: .*a polygon is not a line/);
    expect(() => topoiSplitLines(fc([eastwards]), 0)).toThrow(/greater than zero/);
  });

  it('turns an area with a hole into lines and back', () => {
    const outside = [[7, 45], [7.1, 45], [7.1, 45.1], [7, 45.1], [7, 45]];
    const hole = [[7.04, 45.04], [7.04, 45.06], [7.06, 45.06], [7.06, 45.04], [7.04, 45.04]];
    const lake: GeoJSON.Feature = {
      type: 'Feature',
      properties: { name: 'lake' },
      geometry: { type: 'Polygon', coordinates: [outside, hole] },
    };

    const lines = areasToLines(fc([lake, box(8, 45, 8.1, 45.1)]));
    expect(lines.features.map((feature) => feature.geometry)).toEqual([
      { type: 'MultiLineString', coordinates: [outside, hole] },
      { type: 'LineString', coordinates: [[8, 45], [8.1, 45], [8.1, 45.1], [8, 45.1], [8, 45]] },
    ]);

    const [area] = topoiLinesToAreas(lines).features;
    expect(area.properties).toEqual({ name: 'lake' });
    const rings = (area.geometry as GeoJSON.Polygon).coordinates;
    expect(rings).toHaveLength(2);
    const roundedCorners = (ring: number[][]) =>
      [...new Set(ring.map(([x, y]) => `${x.toFixed(9)} ${y.toFixed(9)}`))].sort();
    expect(rings.map(roundedCorners)).toEqual([outside, hole].map(roundedCorners));

    expect(() => areasToLines(fc([eastwards]))).toThrow(/feature 1 is a LineString/);
  });
});

describe('outline tools', () => {
  // an L of points 0.001 degrees apart, 6 by 6 without the upper right 3 by 3
  const pointsOfL = fc(
    [0, 1, 2, 3, 4, 5, 6].flatMap((x) =>
      [0, 1, 2, 3, 4, 5, 6]
        .filter((y) => x <= 3 || y <= 3)
        .map((y) => point(x / 1000, y / 1000)),
    ),
  );
  const cells = (collection: GeoJSON.FeatureCollection) =>
    collection.features.reduce((sum, feature) => {
      const [ring] = (feature.geometry as GeoJSON.Polygon).coordinates;
      const twice = ring.slice(1).reduce((area, [x, y], i) => area + ring[i][0] * y - x * ring[i][1], 0);
      return sum + (Math.abs(twice) / 2) * 1e6;
    }, 0);

  it('a concave hull follows the points once the longest edge is short enough', () => {
    // one step is 111 m, a diagonal 157 m and the cut across the corner 471 m
    expect(cells(topoiConcaveHull(pointsOfL, 500))).toBeCloseTo(31.5, 6);
    const follows = cells(topoiConcaveHull(pointsOfL, 160));
    expect(follows).toBeGreaterThanOrEqual(27 - 1e-6);
    expect(follows).toBeLessThanOrEqual(27.5 + 1e-6);
  });

  it('triangles between points cover their convex hull', () => {
    const triangles = topoiTriangulation(pointsOfL);
    expect(cells(triangles)).toBeCloseTo(31.5, 6);
    expect(() => topoiTriangulation(fc([point(0, 0), point(1, 1)]))).toThrow(/three points/);
  });
});

describe('overlay tools', () => {
  const a = fc([box(7, 45, 7.2, 45.2, { left: 'A' })]);
  const b = fc([box(7.1, 45.1, 7.3, 45.3, { right: 'B' })]);

  it('intersection returns the shared part carrying both sets of properties', () => {
    const out = topoiOverlay(a, b, 'intersection');
    expect(out.features).toHaveLength(1);
    expect(out.features[0].properties).toEqual({ left: 'A', right: 'B' });
    const { minX, minY, maxX, maxY } = extent(out);
    expect(minX).toBeCloseTo(7.1, 6);
    expect(minY).toBeCloseTo(45.1, 6);
    expect(maxX).toBeCloseTo(7.2, 6);
    expect(maxY).toBeCloseTo(45.2, 6);
  });

  it('difference keeps only the first layer and its properties', () => {
    const out = topoiOverlay(a, b, 'difference');
    expect(out.features).toHaveLength(1);
    expect(out.features[0].properties).toEqual({ left: 'A' });
    // the corner b covered is gone, so the remainder is no longer a rectangle
    const ring = (out.features[0].geometry as GeoJSON.Polygon).coordinates[0];
    expect(ring.length).toBeGreaterThan(5);
  });

  it('symmetric difference has the parts of both layers that are not shared', () => {
    const out = topoiOverlay(a, fc([box(7.1, 45.1, 7.3, 45.3, { left: 'B' })]), 'symmetric-difference');
    expect(out.features.map((feature) => feature.properties)).toEqual([
      { left: 'A' },
      { b_left: 'B' },
    ]);
    expect(extent(fc([out.features[0]])).minX).toBeCloseTo(7, 9);
    expect(extent(fc([out.features[1]])).maxX).toBeCloseTo(7.3, 9);
  });

  it('clip cuts a line down to the polygons of the second layer', () => {
    const line = fc([
      {
        type: 'Feature',
        properties: { id: 'l' },
        geometry: {
          type: 'LineString',
          coordinates: [
            [6.9, 45.1],
            [7.3, 45.1],
          ],
        },
      },
    ]);
    const out = topoiOverlay(line, a, 'clip');
    expect(out.features).toHaveLength(1);
    expect(out.features[0].properties).toEqual({ id: 'l' });
    const { minX, maxX } = extent(out);
    expect(minX).toBeCloseTo(7, 6);
    expect(maxX).toBeCloseTo(7.2, 6);
  });

  it('clipping to an extent splits a concave polygon into two parts', () => {
    // a U opening east: the right half of the extent catches the two arms only
    const u = polygon([
      [0, 0],
      [3, 0],
      [3, 1],
      [1, 1],
      [1, 2],
      [3, 2],
      [3, 3],
      [0, 3],
      [0, 0],
    ]);
    const out = topoiClipRect(fc([u]), [2, -1, 4, 4]);

    expect(out.features).toHaveLength(1);
    const geometry = out.features[0].geometry as GeoJSON.MultiPolygon;
    expect(geometry.type).toBe('MultiPolygon');
    expect(geometry.coordinates).toHaveLength(2);
    for (const [ring] of geometry.coordinates) {
      for (const [x] of ring) expect(x).toBeGreaterThanOrEqual(2 - 1e-6);
    }
  });
});

describe('aggregate tools', () => {
  const parcels = fc([
    box(7, 45, 7.1, 45.1, { region: 'x' }),
    box(7.1, 45, 7.2, 45.1, { region: 'x' }),
    box(7.3, 45, 7.4, 45.1, { region: 'y' }),
  ]);

  it('dissolve groups by a field and unions each group', () => {
    const out = topoiDissolve(parcels, 'region');
    expect(out.features).toHaveLength(2);
    expect(out.features.map((f) => f.properties?.region).sort()).toEqual(['x', 'y']);

    const x = out.features.find((f) => f.properties?.region === 'x');
    if (!x) throw new Error('no group x');
    // the two touching boxes merged, so the group spans both
    const { minX, maxX } = extent(fc([x]));
    expect(minX).toBeCloseTo(7, 6);
    expect(maxX).toBeCloseTo(7.2, 6);
    expect((x.geometry as GeoJSON.Polygon).coordinates[0]).toHaveLength(5);
  });

  it('dissolve without a field merges everything into one feature', () => {
    const out = topoiDissolve(fc([parcels.features[0], parcels.features[1]]), null);
    expect(out.features).toHaveLength(1);
    expect(out.features[0].properties).toEqual({});
  });

  it('dissolve refuses features that are not polygons', () => {
    expect(() => topoiDissolve(fc([point(7, 45)]), null)).toThrow();
  });
});

describe('generate tools', () => {
  it('voronoi returns one cell per point, each keeping its properties', () => {
    const sites = fc([point(7.02, 45.02, { site: 'a' }), point(7.08, 45.08, { site: 'b' })]);
    const out = topoiVoronoi(sites, [7, 45, 7.1, 45.1]);

    expect(out.features).toHaveLength(2);
    expect(out.features.map((f) => f.properties?.site).sort()).toEqual(['a', 'b']);
    for (const f of out.features) expect(f.geometry.type).toBe('Polygon');
    // cells stay inside the envelope
    const { minX, minY, maxX, maxY } = extent(out);
    expect(minX).toBeGreaterThanOrEqual(7 - 1e-6);
    expect(minY).toBeGreaterThanOrEqual(45 - 1e-6);
    expect(maxX).toBeLessThanOrEqual(7.1 + 1e-6);
    expect(maxY).toBeLessThanOrEqual(45.1 + 1e-6);
  });

  it('voronoi refuses a non-point input', () => {
    expect(() => topoiVoronoi(fc([box(7, 45, 7.1, 45.1)]), [7, 45, 7.1, 45.1])).toThrow();
  });

  it('grids cover the extent with metric cells and an id per cell', () => {
    // 0.01 degrees is 788 m of longitude at 45N but 1111 m of latitude, so a
    // 200 m cell needs 4 columns and 6 rows
    const square = topoiGrid([7, 45, 7.01, 45.01], 200, 'square');
    expect(square.features).toHaveLength(24);
    expect(square.features.map((f) => f.properties?.cell_id)).toEqual(
      Array.from({ length: 24 }, (_, i) => i),
    );
    const cell = extent(fc([square.features[0]]));
    const degree = metresPerDegree(45.005);
    expect(cell.lon * degree.lon).toBeCloseTo(200, 3);
    expect(cell.lat * degree.lat).toBeCloseTo(200, 3);

    // hexagons of the same size tile the box in fewer, wider cells
    const hex = topoiGrid([7, 45, 7.01, 45.01], 200, 'hex');
    expect(hex.features).toHaveLength(15);
    for (const f of hex.features) {
      expect((f.geometry as GeoJSON.Polygon).coordinates[0]).toHaveLength(7);
      expect(typeof f.properties?.cell_id).toBe('number');
    }
  });
});

describe('the spatial join', () => {
  const zones = fc([box(7, 45, 7.1, 45.1, { zone: 'north' })]);

  it('intersects copies the source properties onto the features it covers', () => {
    const targets = fc([point(7.05, 45.05, { id: 1 }), point(9, 45, { id: 2 })]);
    const out = topoiSpatialJoin(targets, zones, 'intersects', 'src_');

    expect(out.features.map((f) => f.properties)).toEqual([
      { id: 1, zone: 'north' },
      { id: 2 },
    ]);
  });

  it('the prefix only kicks in where the keys collide', () => {
    const targets = fc([point(7.05, 45.05, { zone: 'mine' })]);
    expect(topoiSpatialJoin(targets, zones, 'intersects', 'src_').features[0].properties).toEqual({
      zone: 'mine',
      src_zone: 'north',
    });
  });

  it('nearest picks the closest source by centroid distance', () => {
    const targets = fc([point(7.05, 45.05, { id: 1 })]);
    const sources = fc([point(7.06, 45.05, { zone: 'near' }), point(8, 45, { zone: 'far' })]);
    expect(topoiSpatialJoin(targets, sources, 'nearest', 's_').features[0].properties).toEqual({
      id: 1,
      zone: 'near',
    });
  });
});

describe('quality tools', () => {
  const bowtie = fc([
    polygon([
      [7, 45],
      [7.01, 45.01],
      [7, 45.01],
      [7.01, 45],
      [7, 45],
    ]),
  ]);

  it('validate names the issue per feature', () => {
    const report = topoiValidate(bowtie);
    expect(report.valid).toBe(false);
    expect(report.invalid).toHaveLength(1);
    expect(report.invalid[0].feature).toBe(0);
    expect(report.invalid[0].issues[0].kind).toBe('self_intersection');
    expect(report.invalid[0].issues[0].message).toMatch(/crosses itself/);

    expect(topoiValidate(fc([box(7, 45, 7.01, 45.01)]))).toEqual({ valid: true, invalid: [] });
  });

  it('make valid repairs the bowtie into two triangles that validate clean', () => {
    const fixed = topoiMakeValid(bowtie);
    expect(fixed.features).toHaveLength(1);
    const geometry = fixed.features[0].geometry as GeoJSON.MultiPolygon;
    expect(geometry.type).toBe('MultiPolygon');
    expect(geometry.coordinates).toHaveLength(2);
    expect(topoiValidate(fixed).valid).toBe(true);
  });

  it('make valid fails loudly when the geometry has nothing left', () => {
    const collapsed = fc([
      polygon([
        [7, 45],
        [7, 45],
        [7, 45],
        [7, 45],
      ]),
    ]);
    expect(() => topoiMakeValid(collapsed)).toThrow(/no area left/);
  });
});

describe('sketch edits', () => {
  const frame = frameFor([7, 45, 7, 45]);

  function geographicLine(meters: [number, number][]): GeoJSON.FeatureCollection {
    return unprojectFc(
      fc([
        { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: meters } },
      ]),
      frame,
    );
  }

  function geographicPolygon(ring: [number, number][]): GeoJSON.FeatureCollection {
    return unprojectFc(fc([polygon(ring, { name: 'plot' })]), frame);
  }

  function expectMeters(result: GeoJSON.FeatureCollection, expected: [number, number][]): void {
    const actual = allCoords(projectFc(result, frame));
    expect(actual).toEqual(expected.map(([x, y]) => [expect.closeTo(x, 5), expect.closeTo(y, 5)]));
  }

  it('reshapes a line along the sketch', () => {
    const line = geographicLine([[0, 0], [10, 0]]);
    const sketch = geographicLine([[2, -1], [2, 3], [6, 3], [6, -1]]);
    expectMeters(topoiReshape(line, sketch, 0.01), [
      [0, 0], [2, 0], [2, 3], [6, 3], [6, 0], [10, 0],
    ]);
  });

  it('reshapes a polygon and keeps its properties', () => {
    const square = geographicPolygon([[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]);
    const sketch = geographicLine([[3, 1], [3, -4], [7, -4], [7, 1]]);
    const reshaped = topoiReshape(square, sketch, 0.01);
    expect(reshaped.features[0].properties).toEqual({ name: 'plot' });
    expectMeters(reshaped, [
      [0, 0], [3, 0], [3, -4], [7, -4], [7, 0], [10, 0], [10, 10], [0, 10], [0, 0],
    ]);
  });

  it('throws the crossing count when the sketch crosses once', () => {
    const line = geographicLine([[0, 0], [10, 0]]);
    expect(() => topoiReshape(line, geographicLine([[2, -1], [2, 3]]), 0.01)).toThrow(/cross/);
  });

  it('extends the picked end of a line to the target', () => {
    const line = geographicLine([[0, 0], [5, 0]]);
    const target = geographicLine([[10, -5], [10, 5]]);
    expectMeters(topoiExtendLine(line, 'end', target, 0.01), [[0, 0], [10, 0]]);
    expect(() => topoiExtendLine(line, 'start', target, 0.01)).toThrow();
  });

  it('trims the picked end of a line at the target', () => {
    const line = geographicLine([[0, 0], [10, 0]]);
    const target = geographicLine([[7, -5], [7, 5]]);
    expectMeters(topoiTrimLine(line, 'end', target, 0.01), [[0, 0], [7, 0]]);
    expectMeters(topoiTrimLine(line, 'start', target, 0.01), [[7, 0], [10, 0]]);
  });

  it.each([10, 100])('edits an end already on the target only by a real move, at %i m', (size) => {
    const tolerance = 0.01;
    let extendedToNextWall = 0;
    for (let i = 0; i < 200; i += 1) {
      const local = frameFor([-179 + i * 1.79, 60, -179 + i * 1.79, 60]);
      const lineIn = (meters: [number, number][]) =>
        unprojectFc(
          fc([
            {
              type: 'Feature',
              properties: {},
              geometry: { type: 'LineString', coordinates: meters },
            },
          ]),
          local,
        );
      const tilt = size * Math.sin(i) * 0.1;
      const target = lineIn([
        [size * 0.3 + tilt, -size],
        [size * 0.3, size],
        [size, size],
        [size - tilt, -size],
      ]);
      const extended = topoiExtendLine(lineIn([[-size, tilt], [0, 0]]), 'end', target, tolerance);
      const endOf = (line: GeoJSON.FeatureCollection) => allCoords(projectFc(line, local))[1];
      const [endX, endY] = endOf(extended);

      expect(() => topoiTrimLine(extended, 'end', target, tolerance)).toThrow();
      const [againX, againY] = endOf(topoiExtendLine(extended, 'end', target, tolerance));
      if (Math.hypot(againX - endX, againY - endY) > size * 0.3) extendedToNextWall += 1;
    }
    expect(extendedToNextWall).toBe(200);
  });

  it('squares the corners in meters, not in degrees', () => {
    const north = frameFor([7, 60, 7, 60]);
    const skewed = unprojectFc(
      fc([polygon([[0, 0], [100, 3], [102, 100], [1, 98], [0, 0]])]),
      north,
    );
    const worstCornerError = (ring: number[][]) => {
      const open = ring.slice(0, -1);
      const errors = open.map(([x, y], i) => {
        const [beforeX, beforeY] = open.at(i - 1)!;
        const [afterX, afterY] = open[(i + 1) % open.length];
        const turn = Math.atan2(beforeY - y, beforeX - x) - Math.atan2(afterY - y, afterX - x);
        const angle = Math.abs((turn * 180) / Math.PI);
        return Math.abs(Math.min(angle, 360 - angle) - 90);
      });
      return Math.max(...errors);
    };

    const squared = topoiOrthogonalize(skewed, 15);
    const inMeters = projectFc(squared, frameFor(bboxOf([skewed])));
    expect(worstCornerError(allCoords(inMeters))).toBeLessThan(1e-6);
    expect(worstCornerError(allCoords(squared))).toBeGreaterThan(0.1);
  });
});

describe('repairing layers', () => {
  const degreesNorth = (meters: number) => 45 + meters / M_PER_DEG_LAT;
  const degreesEast = (meters: number) =>
    7 + meters / (M_PER_DEG_LON_EQUATOR * Math.cos((45 * Math.PI) / 180));
  const meterLine = (points: [number, number][]): GeoJSON.Feature => ({
    type: 'Feature',
    properties: {},
    geometry: {
      type: 'LineString',
      coordinates: points.map(([x, y]) => [degreesEast(x), degreesNorth(y)]),
    },
  });

  it('joins an end 30 cm short of a road in meters and leaves one 80 cm short', () => {
    const roads = fc([
      meterLine([[0, 0], [100, 0]]),
      meterLine([[40, 0.3], [40, 50]]),
      meterLine([[70, 0.8], [70, 50]]),
    ]);
    const { collection, changes } = topoiRepairLines(roads, 0.5, true, 0);
    expect(changes).toEqual({
      duplicates_removed: 0,
      ends_joined: 1,
      collapsed_removed: 0,
      crossings_cut: 1,
      loose_ends_removed: 0,
    });
    expect(collection.features).toHaveLength(4);
    const [west, east, joined] = collection.features.map(
      ({ geometry }) => (geometry as GeoJSON.LineString).coordinates,
    );
    expect(west.at(-1)).toEqual(east[0]);
    expect(joined[0]).toEqual(east[0]);
  });

  it('fills a hole by its size in square meters', () => {
    const corner = (x: number, y: number): [number, number] => [degreesEast(x), degreesNorth(y)];
    const ring = (from: number, to: number) => [
      corner(from, from),
      corner(to, from),
      corner(to, to),
      corner(from, to),
      corner(from, from),
    ];
    const field: GeoJSON.Feature = {
      type: 'Feature',
      properties: { name: 'field' },
      geometry: { type: 'Polygon', coordinates: [ring(0, 50), ring(20, 23)] },
    };
    const holes = (largest: number) => {
      const { collection } = topoiRepairAreas(fc([field]), 0, largest);
      return (collection.features[0].geometry as GeoJSON.Polygon).coordinates.length - 1;
    };
    expect([holes(8.5), holes(9.5)]).toEqual([1, 0]);
  });

  it('gives the shared area of each pair and nothing for a missing shape', () => {
    const [left, right] = [box(7, 45, 7.2, 45.1), box(7.1, 45, 7.3, 45.1)].map((f) => f.geometry);
    const [shared, missing] = topoiPairOverlaps([
      { first: left, second: right },
      { first: left, second: null },
    ]);
    const [west, south, east, north] = bboxOf([
      fc([{ type: 'Feature', properties: {}, geometry: shared as GeoJSON.Geometry }]),
    ]);
    expect(west).toBeCloseTo(7.1, 9);
    expect(east).toBeCloseTo(7.2, 9);
    expect([south, north].map((v) => Number(v.toFixed(9)))).toEqual([45, 45.1]);
    expect(missing).toBeNull();
  });
});
