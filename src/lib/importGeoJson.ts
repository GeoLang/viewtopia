/**
 * File imports for the drag-and-drop panel: every format its UI claims parses to
 * a FeatureCollection, which the agent-layer store then draws on any renderer.
 */
import { kml, gpx } from '@tmcw/togeojson';
import { toFeatureCollection } from '../store/agentLayers';
import { csvNumber, parseCsv } from './csv';
import { csvCoordColumns } from './trackParsers';

export const IMPORT_FORMATS = ['.geojson', '.json', '.kml', '.gpx', '.csv'];

/** Read by DuckDB spatial instead of parseImport, sidecars included. */
export const VECTOR_IMPORT_FORMATS = [
  '.gpkg',
  '.shp',
  '.dbf',
  '.shx',
  '.prj',
  '.cpg',
  '.fgb',
  '.parquet',
  '.geoparquet',
  '.zip',
];

export const ALL_IMPORT_FORMATS = [...IMPORT_FORMATS, ...VECTOR_IMPORT_FORMATS];

const GEOMETRY_TYPES = [
  'Point',
  'MultiPoint',
  'LineString',
  'MultiLineString',
  'Polygon',
  'MultiPolygon',
  'GeometryCollection',
];

function parseXml(text: string, kind: 'kml' | 'gpx'): GeoJSON.FeatureCollection {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error(`${kind} is not valid XML`);
  const parsed = kind === 'kml' ? kml(doc) : gpx(doc);
  // KML placemarks can carry no geometry at all, and nothing can draw those
  return {
    type: 'FeatureCollection',
    features: parsed.features.filter((f): f is GeoJSON.Feature => !!f.geometry),
  };
}

export interface ParsedImport extends GeoJSON.FeatureCollection {
  skippedRowCount: number;
}

/** One point feature per row, every column kept as a property. */
function parseCsvPoints(text: string): ParsedImport {
  const { columns, rows, misalignedRowCount } = parseCsv(text);
  const { lonIdx, latIdx } = csvCoordColumns(columns.map((h) => h.toLowerCase()));

  const features: GeoJSON.Feature[] = [];
  for (const cells of rows) {
    const lon = csvNumber(cells[lonIdx]);
    const lat = csvNumber(cells[latIdx]);
    if (lon === null || lat === null) continue;
    const properties: Record<string, string> = {};
    columns.forEach((column, i) => {
      if (i !== lonIdx && i !== latIdx && cells[i] !== undefined) properties[column] = cells[i];
    });
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lon, lat] },
      properties,
    });
  }
  if (features.length === 0) throw new Error('no CSV row has a valid longitude and latitude');
  return {
    type: 'FeatureCollection',
    features,
    skippedRowCount: misalignedRowCount + rows.length - features.length,
  };
}

// python's json module writes NaN and Infinity, which json does not have
const withoutPythonNumbers = (text: string) =>
  text.replace(/"(?:[^"\\]|\\.)*"|-?\b(?:NaN|Infinity)\b/g, (token) => (token.startsWith('"') ? token : 'null'));

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return JSON.parse(withoutPythonNumbers(text));
  }
}

/** Parse an imported file by extension. Throws with a user-facing reason. */
export function parseImport(name: string, text: string): ParsedImport {
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext === 'csv') return parseCsvPoints(text);
  let collection: GeoJSON.FeatureCollection | null;
  if (ext === 'geojson' || ext === 'json') {
    let raw: unknown;
    try {
      raw = parseJson(text);
    } catch {
      throw new Error('not valid JSON');
    }
    collection = toFeatureCollection(raw);
    // the renderers throw on an unknown geometry, so reject it here instead
    if (!collection || !collection.features.every((f) => GEOMETRY_TYPES.includes(f.geometry?.type)))
      throw new Error('not GeoJSON');
  } else if (ext === 'kml' || ext === 'gpx') {
    collection = parseXml(text, ext);
  } else {
    throw new Error(`unsupported format: .${ext}`);
  }
  if (collection.features.length === 0) throw new Error('no features found');
  return { ...collection, skippedRowCount: 0 };
}
