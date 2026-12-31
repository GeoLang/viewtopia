import type { LonLat } from '../rasterTools/rasterOps';

type Place = [x: number, y: number, z: number];

const RADIANS = Math.PI / 180;
// WGS 84
const EQUATOR_RADIUS = 6378137;
const FLATTENING = 1 / 298.257223563;
const ECCENTRICITY_SQUARED = FLATTENING * (2 - FLATTENING);

function placeOnEarth([longitude, latitude]: LonLat): Place {
  const [east, north] = [longitude * RADIANS, latitude * RADIANS];
  const radius = EQUATOR_RADIUS / Math.sqrt(1 - ECCENTRICITY_SQUARED * Math.sin(north) ** 2);
  return [
    radius * Math.cos(north) * Math.cos(east),
    radius * Math.cos(north) * Math.sin(east),
    radius * (1 - ECCENTRICITY_SQUARED) * Math.sin(north),
  ];
}

const between = (from: LonLat, to: LonLat): Place => {
  const [start, end] = [placeOnEarth(from), placeOnEarth(to)];
  return [end[0] - start[0], end[1] - start[1], end[2] - start[2]];
};

// along the chord, for places that are near each other
export const metresBetween = (from: LonLat, to: LonLat) => Math.hypot(...between(from, to));

// of a cell from the middles of its west, east, north and south sides
export function squareMetresOfCell(west: LonLat, east: LonLat, north: LonLat, south: LonLat): number {
  const [across, down] = [between(west, east), between(north, south)];
  return Math.hypot(
    across[1] * down[2] - across[2] * down[1],
    across[2] * down[0] - across[0] * down[2],
    across[0] * down[1] - across[1] * down[0],
  );
}

export type GroundUnit = 'degrees' | 'metres' | 'other';

const isNear = (value: number, wanted: number, share: number) => Math.abs(value / wanted - 1) < share;

// projections stretch metres by a few percent, and the units nearest to a metre are yards of 0.914 m
const MOST_STRETCH = 0.07;

export function groundUnitOf(cell: LonLat, next: LonLat, unitsBetween: number): GroundUnit {
  const degrees = Math.hypot(next[0] - cell[0], next[1] - cell[1]);
  if (isNear(degrees, unitsBetween, 0.01)) return 'degrees';
  return isNear(metresBetween(cell, next), unitsBetween, MOST_STRETCH) ? 'metres' : 'other';
}
