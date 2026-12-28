import { currentGeoJsonSources, type GeoJsonSource } from '../../lib/geojsonSources';

type PolygonCoordinates = GeoJSON.Polygon['coordinates'];

function polygonsOf(geometry: GeoJSON.Geometry | null): PolygonCoordinates[] {
  if (geometry?.type === 'Polygon') return [geometry.coordinates];
  if (geometry?.type === 'MultiPolygon') return geometry.coordinates;
  if (geometry?.type === 'GeometryCollection') return geometry.geometries.flatMap(polygonsOf);
  return [];
}

export function hasPolygons({ geojson }: GeoJsonSource): boolean {
  return geojson.features.some(({ geometry }) => polygonsOf(geometry).length > 0);
}

export function outlineOfLayer(layerId: string): PolygonCoordinates[] {
  const layer = currentGeoJsonSources().find(({ id }) => id === layerId);
  if (!layer) throw new Error('The layer of the outline is no longer on the map.');
  return layer.geojson.features
    .flatMap(({ geometry }) => polygonsOf(geometry))
    // tiletopia takes positions without a height
    .map((rings) => rings.map((ring) => ring.map((position) => position.slice(0, 2))));
}
