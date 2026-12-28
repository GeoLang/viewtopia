import type { GeoJsonSource } from '../../lib/geojsonSources';

export interface AreaChoice {
  value: string;
  label: string;
  area: GeoJSON.Polygon;
}

function polygonsOf(feature: GeoJSON.Feature): GeoJSON.Polygon[] {
  const { geometry } = feature;
  if (geometry?.type === 'Polygon') return [geometry];
  if (geometry?.type !== 'MultiPolygon') return [];
  return geometry.coordinates.map((coordinates) => ({ type: 'Polygon', coordinates }));
}

/** Every drawn area, and every layer that is one single area. */
export function areaChoices(sources: GeoJsonSource[]): AreaChoice[] {
  return sources.flatMap(({ id, name, geojson }) => {
    const areas = geojson.features.flatMap(polygonsOf);
    if (id === 'draw:features') {
      return areas.map((area, index) => ({
        value: `${id}:${index}`,
        label: `Drawn area ${index + 1}`,
        area,
      }));
    }
    return areas.length === 1 ? [{ value: id, label: name, area: areas[0] }] : [];
  });
}
