import { currentGeoJsonSources, type GeoJsonSource } from '../../lib/geojsonSources';

type PolygonCoordinates = GeoJSON.Polygon['coordinates'];

export interface LayerColumn {
  layerId: string;
  // null gives every shape the number 1
  column: string | null;
}

export interface ValuedShape {
  value: number;
  geometry: GeoJSON.Geometry;
}

function polygonsOf(geometry: GeoJSON.Geometry | null): PolygonCoordinates[] {
  if (geometry?.type === 'Polygon') return [geometry.coordinates];
  if (geometry?.type === 'MultiPolygon') return geometry.coordinates;
  if (geometry?.type === 'GeometryCollection') return geometry.geometries.flatMap(polygonsOf);
  return [];
}

export function hasPolygons({ geojson }: GeoJsonSource): boolean {
  return geojson.features.some(({ geometry }) => polygonsOf(geometry).length > 0);
}

export function layerOnTheMap(layerId: string): GeoJsonSource {
  const layer = currentGeoJsonSources().find(({ id }) => id === layerId);
  if (!layer) throw new Error('The picked layer is no longer on the map.');
  return layer;
}

export function outlineOfLayer(layerId: string): PolygonCoordinates[] {
  return layerOnTheMap(layerId)
    .geojson.features.flatMap(({ geometry }) => polygonsOf(geometry))
    // tiletopia takes positions without a height
    .map((rings) => rings.map((ring) => ring.map((position) => position.slice(0, 2))));
}

function columnNumber(feature: GeoJSON.Feature, column: string): number | null {
  const value: unknown = feature.properties?.[column];
  if (typeof value !== 'number' && (typeof value !== 'string' || value.trim() === '')) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function numberColumnsOf({ geojson }: GeoJsonSource): string[] {
  const names = new Set(geojson.features.flatMap(({ properties }) => Object.keys(properties ?? {})));
  return [...names].filter((name) => geojson.features.some((feature) => columnNumber(feature, name) !== null));
}

export function shapesWithoutNumber({ geojson }: GeoJsonSource, column: string): number {
  return geojson.features.filter((feature) => columnNumber(feature, column) === null).length;
}

export function valuedShapesOfLayer({ layerId, column }: LayerColumn): ValuedShape[] {
  return layerOnTheMap(layerId).geojson.features.flatMap((feature) => {
    const value = column === null ? 1 : columnNumber(feature, column);
    return feature.geometry && value !== null ? [{ value, geometry: feature.geometry }] : [];
  });
}
