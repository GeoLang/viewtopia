import {
  Cartesian3,
  Cartographic,
  ConstantProperty,
  EllipsoidTerrainProvider,
  sampleTerrainMostDetailed,
  type Entity,
  type GeoJsonDataSource,
  type PolylineGraphics,
  type TerrainProvider,
} from 'cesium';

export type LineHeights =
  | { from: 'file'; addedMetres: number }
  | { from: 'height'; field: string; addedMetres: number }
  | { from: 'depth'; field: string };

export async function groundHeights(terrain: TerrainProvider, places: Cartographic[]): Promise<(number | undefined)[]> {
  if (terrain instanceof EllipsoidTerrainProvider) return places.map(() => 0);
  if (!terrain.availability) {
    throw new Error('This terrain does not list its tiles, so the height of the ground is unknown.');
  }
  const sampled = await sampleTerrainMostDetailed(terrain, places.map((place) => Cartographic.clone(place)));
  // cesium sets the height to undefined where the terrain has no tile
  return sampled.map(({ height }) => height as number | undefined);
}

export interface LineOnGlobe {
  line: PolylineGraphics;
  points: Cartographic[];
  properties: GeoJSON.GeoJsonProperties;
}

export function readLines(source: GeoJsonDataSource): LineOnGlobe[] {
  return source.entities.values.flatMap(({ polyline: line, properties }: Entity) => {
    if (!line?.positions) return [];
    const positions = line.positions.getValue() as Cartesian3[];
    return [{ line, points: positions.map((position) => Cartographic.fromCartesian(position)), properties: properties?.getValue() }];
  });
}

function setHeights({ line, points }: LineOnGlobe, heights: number[]): void {
  line.positions = new ConstantProperty(
    points.map(({ longitude, latitude }, index) => Cartesian3.fromRadians(longitude, latitude, heights[index])),
  );
}

export async function placeLines(lines: LineOnGlobe[], lineHeights: LineHeights, terrain: TerrainProvider): Promise<void> {
  if (lineHeights.from === 'file') {
    for (const line of lines) {
      setHeights(line, line.points.map(({ height }) => height + lineHeights.addedMetres));
    }
    return;
  }
  const { field } = lineHeights;
  const measured = lines.flatMap((line) => {
    const metres: unknown = line.properties?.[field];
    return typeof metres === 'number' ? [{ line, metres }] : [];
  });
  if (lineHeights.from === 'height') {
    for (const { line, metres } of measured) {
      setHeights(line, line.points.map(() => metres + lineHeights.addedMetres));
    }
    return;
  }
  const grounds = await groundHeights(terrain, measured.flatMap(({ line }) => line.points));
  let first = 0;
  let withoutGround = 0;
  for (const { line, metres } of measured) {
    const ground = grounds.slice(first, first + line.points.length).filter((height) => height !== undefined);
    first += line.points.length;
    if (ground.length === line.points.length) setHeights(line, ground.map((height) => height - metres));
    else withoutGround += 1;
  }
  if (withoutGround > 0) throw new Error(`Lines with no terrain above them, drawn as in the file: ${withoutGround}`);
}
