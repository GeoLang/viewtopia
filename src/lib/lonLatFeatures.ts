import { coordinatesToLonLat } from '../overlay/projicio';
import { inRangeFeatures } from '../store/agentLayers';

// EPSG:4326, urn:ogc:def:crs:EPSG::4326, urn:ogc:def:crs:OGC:1.3:CRS84 and the opengis.net URLs
const LON_LAT_CRS = /(EPSG[:/](.*[:/])?4326|CRS84)$/i;

type GeoJsonWithCrs = GeoJSON.FeatureCollection & {
  crs?: { properties?: { name?: unknown } } | null;
};

type ReplacePosition = (position: GeoJSON.Position) => GeoJSON.Position;

function replacePositions(coordinates: unknown, replace: ReplacePosition): unknown {
  if (!Array.isArray(coordinates)) return coordinates;
  return typeof coordinates[0] === 'number'
    ? replace(coordinates as GeoJSON.Position)
    : coordinates.map((inner) => replacePositions(inner, replace));
}

function withPositions(geometry: GeoJSON.Geometry, replace: ReplacePosition): GeoJSON.Geometry {
  if (geometry.type === 'GeometryCollection') {
    return { ...geometry, geometries: geometry.geometries.map((g) => withPositions(g, replace)) };
  }
  const coordinates = replacePositions(geometry.coordinates, replace);
  return { ...geometry, coordinates } as GeoJSON.Geometry;
}

async function convertedToLonLat(source: GeoJsonWithCrs): Promise<GeoJSON.FeatureCollection> {
  const { crs, ...collection } = source;
  if (!crs) return collection;
  const name = crs.properties?.name;
  if (typeof name !== 'string') throw new Error('the GeoJSON has a crs member with no name');
  if (LON_LAT_CRS.test(name)) return collection;

  const geometries = collection.features.flatMap((feature) => feature.geometry ?? []);
  const flat: number[] = [];
  for (const geometry of geometries) {
    withPositions(geometry, (position) => {
      flat.push(position[0], position[1]);
      return position;
    });
  }

  let converted: Float64Array;
  try {
    converted = await coordinatesToLonLat(name, new Float64Array(flat));
  } catch (failure) {
    const reason = failure instanceof Error ? failure.message : String(failure);
    throw new Error(`could not convert from ${name} to longitude and latitude: ${reason}`);
  }

  let next = 0;
  const nextConverted: ReplacePosition = (position) => [
    converted[next++],
    converted[next++],
    ...position.slice(2),
  ];
  return {
    type: 'FeatureCollection',
    features: collection.features.map((feature) =>
      feature.geometry
        ? { ...feature, geometry: withPositions(feature.geometry, nextConverted) }
        : feature,
    ),
  };
}

export interface LonLatFeatures {
  geojson: GeoJSON.FeatureCollection;
  leftOutCount: number;
}

export async function lonLatFeatures(source: GeoJSON.FeatureCollection): Promise<LonLatFeatures> {
  const collection = await convertedToLonLat(source);
  const geojson = inRangeFeatures(collection);
  if (geojson.features.length === 0) {
    throw new Error(
      'no feature has a valid longitude and latitude. Data in a projected coordinate system has to be saved in EPSG:4326 first',
    );
  }
  return { geojson, leftOutCount: collection.features.length - geojson.features.length };
}

export function leftOutNote(leftOutCount: number): string {
  if (leftOutCount === 0) return '';
  const features = leftOutCount === 1 ? 'feature' : 'features';
  return `, ${leftOutCount} ${features} with no valid longitude and latitude left out`;
}
