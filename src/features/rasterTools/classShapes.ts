import { propertyKeys, type GeoJsonSource } from '../../lib/geojsonSources';
import { layerOnTheMap, type LayerColumn } from './layerShapes';

export const DRAWN_LAYER_ID = 'draw:features';
export const CLASS_COLUMN = 'class';

export interface ClassedShape {
  class: string;
  geometry: GeoJSON.Geometry;
}

const PLACES: GeoJSON.Geometry['type'][] = ['Point', 'MultiPoint', 'Polygon', 'MultiPolygon'];

export function isPlace({ geometry }: GeoJSON.Feature): boolean {
  return geometry !== null && PLACES.includes(geometry.type);
}

function classOf(feature: GeoJSON.Feature, column: string): string {
  const value: unknown = feature.properties?.[column];
  return ['string', 'number', 'boolean'].includes(typeof value) ? String(value).trim() : '';
}

export function classColumnsOf(layer: GeoJsonSource): string[] {
  const places = layer.geojson.features.filter(isPlace);
  return propertyKeys(layer).filter((column) => places.some((place) => classOf(place, column) !== ''));
}

export function classedShapes({ geojson }: GeoJsonSource, column: string): ClassedShape[] {
  return geojson.features.filter(isPlace).flatMap((place) => {
    const className = classOf(place, column);
    return className === '' ? [] : [{ class: className, geometry: place.geometry }];
  });
}

export function classedShapesOfLayer({ layerId, column }: LayerColumn): ClassedShape[] {
  return column === null ? [] : classedShapes(layerOnTheMap(layerId), column);
}
