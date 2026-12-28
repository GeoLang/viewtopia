import { describe, expect, it } from 'vitest';
import { featureDistances } from '../../src/toolbox/distances';

const layer = (...geometries: (GeoJSON.Geometry | [string, GeoJSON.Geometry])[]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: geometries.map((entry) =>
    Array.isArray(entry)
      ? { type: 'Feature', geometry: entry[1], properties: { name: entry[0] } }
      : { type: 'Feature', geometry: entry, properties: {} },
  ),
});
const point = (...coordinates: GeoJSON.Position): GeoJSON.Point => ({ type: 'Point', coordinates });
const line = (...coordinates: GeoJSON.Position[]): GeoJSON.LineString => ({ type: 'LineString', coordinates });
const square = (west: number, south: number, size: number): GeoJSON.Polygon => ({
  type: 'Polygon',
  coordinates: [
    [
      [west, south],
      [west + size, south],
      [west + size, south + size],
      [west, south + size],
      [west, south],
    ],
  ],
});

const meters = (a: GeoJSON.FeatureCollection, b: GeoJSON.FeatureCollection | null = null) =>
  featureDistances(a, b).features.map(({ properties }) => properties!.distance_m);

// the expected metres are from pyproj 3, Geod(ellps="WGS84")
describe('distances between features', () => {
  it('measures points on the ellipsoid, across the 180 degree line too', () => {
    expect(meters(layer(point(-79.38, 43.65), point(-75.7, 45.42)))).toEqual([352416.37]);
    expect(meters(layer(point(-79.38, 43.65), point(151.2, -33.87)))).toEqual([15565346.65]);
    expect(meters(layer(point(179.9, -17), point(-179.9, -17)))).toEqual([21297.17]);
    expect(meters(layer(point(0, 0), point(1, 0)))).toEqual([111319.49]);
  });

  it('lists each pair of one layer once, with names and feature numbers', () => {
    const result = featureDistances(
      layer(['a', point(0, 0)], ['b', point(0, 1)], ['c', point(1, 0)]),
      null,
    );
    expect(
      result.features.map(({ properties: p }) => [p!.from_feature, p!.from, p!.to_feature, p!.to]),
    ).toEqual([
      [1, 'a', 2, 'b'],
      [1, 'a', 3, 'c'],
      [2, 'b', 3, 'c'],
    ]);
  });

  it('lists every pair of two layers, also of a feature with itself', () => {
    const places = layer(point(0, 0), point(0, 1));
    expect(meters(places, places)).toEqual([0, 110574.39, 110574.39, 0]);
  });

  it('uses the closest place on a long line and draws the line to it', () => {
    const [{ geometry, properties }] = featureDistances(
      layer(point(-79, 44.9)),
      layer(line([-80, 45], [-78, 45])),
    ).features;
    expect(Math.abs(properties!.distance_m - 11599.64)).toBeLessThan(0.05);
    const [start, end] = (geometry as GeoJSON.LineString).coordinates;
    expect(start[0]).toBeCloseTo(-79, 7);
    expect(end[1]).toBeCloseTo(45.004378, 5);
  });

  it('finds the closest place whichever layer has the corner', () => {
    const bent = layer(line([-0.7, 0.3], [0.7, 0.3], [0.05, 0]));
    const origin = layer(point(0, 0));
    expect(meters(origin, bent)).toEqual([5565.97]);
    expect(meters(bent, origin)).toEqual([5565.97]);
    const long = layer(line([-80, 45], [-78, 45]));
    const beside = layer(point(-78.98, 44.9));
    expect(meters(long, beside)).toEqual(meters(beside, long));
  });

  it('gives 0 and no line for features that touch, cross or are inside', () => {
    const area = layer(square(0, 0, 0.01));
    const others = layer(
      point(0.005, 0.005),
      line([-0.01, 0.005], [0.02, 0.005]),
      square(0.01, 0, 0.01),
      square(0.011, 0, 0.001),
    );
    expect(meters(area, others)).toEqual([0, 0, 0, 111.32]);
    expect(featureDistances(area, others).features[0].geometry).toBeNull();
  });

  it('measures to an inner ring from inside a hole', () => {
    const ring = square(0, 0, 0.01);
    ring.coordinates.push(square(0.002, 0.002, 0.006).coordinates[0]);
    expect(meters(layer(point(0.003, 0.005)), layer(ring))).toEqual([111.32]);
  });

  it('refuses more than 20000 pairs with what fits', () => {
    const many = (count: number) => layer(...Array.from({ length: count }, (_, index) => point(index / 1000, 0)));
    expect(featureDistances(many(200), null).features).toHaveLength(19900);
    expect(() => featureDistances(many(201), null)).toThrow(
      'that is 20100 pairs and the limit is 20000: 200 features in one layer, or two layers of 100 and 200',
    );
  });
});
