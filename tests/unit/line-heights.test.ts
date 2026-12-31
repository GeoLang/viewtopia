import { expect, it, vi } from 'vitest';

const RAISED_GROUND = 40;
const EDGE_OF_TERRAIN = 10;

// the terrain tiles come over the network
vi.mock('cesium', async (importOriginal) => {
  const real = await importOriginal<typeof import('cesium')>();
  return {
    ...real,
    sampleTerrainMostDetailed: async (_: unknown, places: import('cesium').Cartographic[]) => {
      for (const place of places) {
        const longitude = real.Math.toDegrees(place.longitude);
        place.height = (longitude > EDGE_OF_TERRAIN ? undefined : RAISED_GROUND + longitude) as number;
      }
      return places;
    },
  };
});

import { Cartographic, EllipsoidTerrainProvider, GeoJsonDataSource, type Cartesian3, type TerrainProvider } from 'cesium';
import { placeLines, readLines, type LineHeights } from '../../src/features/lineHeights/lineHeights';

const FLAT = new EllipsoidTerrainProvider();
const RAISED = { availability: {} } as TerrainProvider;

const line = (coordinates: number[][], properties: Record<string, unknown>): GeoJSON.Feature => ({
  type: 'Feature',
  properties,
  geometry: { type: 'LineString', coordinates },
});

async function placed(features: GeoJSON.Feature[], lineHeights: LineHeights, terrain: TerrainProvider) {
  const source = await GeoJsonDataSource.load({ type: 'FeatureCollection', features });
  const lines = readLines(source);
  const failure = await placeLines(lines, lineHeights, terrain).then(
    () => null,
    (error: Error) => error.message,
  );
  const heights = source.entities.values.map((entity) =>
    (entity.polyline!.positions!.getValue() as Cartesian3[]).map((position) =>
      Number(Cartographic.fromCartesian(position).height.toFixed(3)),
    ),
  );
  return { heights, failure };
}

const PIPES = [
  line([[4, 52], [6, 52]], { depth: 2.5, invert: -1.2 }),
  line([[4, 53, 7], [6, 53, 9]], { depth: null }),
];

it('draws a line at its depth below each point of the terrain', async () => {
  const { heights, failure } = await placed(PIPES, { from: 'depth', field: 'depth' }, RAISED);
  expect(heights).toEqual([[41.5, 43.5], [7, 9]]);
  expect(failure).toBeNull();
});

it('measures depth from zero on a globe without terrain', async () => {
  const { heights } = await placed(PIPES, { from: 'depth', field: 'depth' }, FLAT);
  expect(heights[0]).toEqual([-2.5, -2.5]);
});

it('adds the correction to a height column', async () => {
  const { heights } = await placed(PIPES, { from: 'height', field: 'invert', addedMetres: 43.3 }, RAISED);
  expect(heights).toEqual([[42.1, 42.1], [7, 9]]);
});

it('adds the correction to the heights in the file', async () => {
  const { heights } = await placed(PIPES, { from: 'file', addedMetres: 10 }, RAISED);
  expect(heights).toEqual([[10, 10], [17, 19]]);
});

it('leaves a line past the edge of the terrain where it was, and gives the number of them', async () => {
  const beyond = line([[9, 52], [11, 52]], { depth: 2 });
  const { heights, failure } = await placed([beyond, PIPES[0]], { from: 'depth', field: 'depth' }, RAISED);
  expect(heights).toEqual([[0, 0], [41.5, 43.5]]);
  expect(failure).toBe('Lines with no terrain above them, drawn as in the file: 1');
});

it('gives a reason when the terrain does not list its tiles', async () => {
  const { failure } = await placed(PIPES, { from: 'depth', field: 'depth' }, {} as TerrainProvider);
  expect(failure).toContain('does not list its tiles');
});
