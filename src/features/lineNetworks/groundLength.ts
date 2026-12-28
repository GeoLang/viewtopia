import { Cartographic, EllipsoidGeodesic } from 'cesium';

export function groundDistance([lonA, latA]: GeoJSON.Position, [lonB, latB]: GeoJSON.Position): number {
  return new EllipsoidGeodesic(
    Cartographic.fromDegrees(lonA, latA),
    Cartographic.fromDegrees(lonB, latB),
  ).surfaceDistance;
}

export function groundLength(coordinates: GeoJSON.Position[]): number {
  return coordinates
    .slice(1)
    .reduce((length, position, index) => length + groundDistance(coordinates[index], position), 0);
}

/** The piece of a line between two distances from its start, which can be one point long. */
export function linePart(
  coordinates: GeoJSON.Position[],
  fromMeters: number,
  toMeters: number,
): GeoJSON.Position[] {
  const part: GeoJSON.Position[] = [];
  let start = 0;
  coordinates.slice(1).forEach((segmentEnd, index) => {
    const segmentStart = coordinates[index];
    const length = groundDistance(segmentStart, segmentEnd);
    const end = start + length;
    const at = (meters: number): GeoJSON.Position => {
      const fraction = length === 0 ? 0 : (meters - start) / length;
      return segmentStart.slice(0, 2).map((value, axis) => value + fraction * (segmentEnd[axis] - value));
    };
    if (part.length === 0 && fromMeters <= end) part.push(at(fromMeters));
    if (part.length > 0 && toMeters > start && fromMeters < end) {
      part.push(toMeters < end ? at(toMeters) : segmentEnd.slice(0, 2));
    }
    start = end;
  });
  return part;
}
