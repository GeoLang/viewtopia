/**
 * Parsers for point-track imports. Each returns [lng, lat, ele?] tuples so
 * renderers can build a polyline plus points directly.
 */

import { csvNumber, csvReadingNote, parseCsv } from './csv';

export type TrackPoint = [number, number, number?];

export interface ParsedTrack {
  name: string;
  points: TrackPoint[];
  skippedRowCount: number;
  readingNote: string;
}

function parseGpx(text: string): TrackPoint[] {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  // gpx files list places of interest as wpt beside the recorded trkpt, and planned routes as rtept
  const nodes = ['trkpt', 'rtept', 'wpt']
    .map((tag) => [...doc.querySelectorAll(tag)])
    .find((found) => found.length > 0) ?? [];
  const points: TrackPoint[] = [];
  nodes.forEach((n) => {
    const lat = Number(n.getAttribute('lat'));
    const lon = Number(n.getAttribute('lon'));
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    const eleText = n.querySelector('ele')?.textContent;
    const ele = eleText ? Number(eleText) : undefined;
    points.push([lon, lat, Number.isFinite(ele as number) ? ele : undefined]);
  });
  return points;
}

function parseKml(text: string): TrackPoint[] {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const coordEls = doc.querySelectorAll('coordinates');
  const points: TrackPoint[] = [];
  coordEls.forEach((el) => {
    const raw = el.textContent?.trim() ?? '';
    for (const tuple of raw.split(/\s+/)) {
      const [lon, lat, alt] = tuple.split(',').map(Number);
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
      points.push([lon, lat, Number.isFinite(alt) ? alt : undefined]);
    }
  });
  return points;
}

export const LONGITUDE_COLUMNS = ['lon', 'lng', 'longitude', 'x'];
export const LATITUDE_COLUMNS = ['lat', 'latitude', 'y'];

/** Column positions of the coordinate fields in a lower-cased CSV header. */
export function csvCoordColumns(header: string[]): {
  lonIdx: number;
  latIdx: number;
  eleIdx: number;
} {
  const lonIdx = header.findIndex((h) => LONGITUDE_COLUMNS.includes(h));
  const latIdx = header.findIndex((h) => LATITUDE_COLUMNS.includes(h));
  if (lonIdx < 0 || latIdx < 0) throw new Error('CSV needs a longitude and a latitude column');
  return {
    lonIdx,
    latIdx,
    eleIdx: header.findIndex((h) =>
      ['ele', 'elevation', 'alt', 'altitude', 'z'].includes(h),
    ),
  };
}

function parseCsvTrack(name: string, text: string): ParsedTrack {
  const table = parseCsv(text);
  const { columns, rows, misalignedRowCount } = table;
  const { lonIdx, latIdx, eleIdx } = csvCoordColumns(columns.map((h) => h.toLowerCase()));
  const points: TrackPoint[] = [];
  for (const cells of rows) {
    const lon = csvNumber(cells[lonIdx]);
    const lat = csvNumber(cells[latIdx]);
    if (lon === null || lat === null) continue;
    points.push([lon, lat, csvNumber(cells[eleIdx]) ?? undefined]);
  }
  return { name, points, skippedRowCount: misalignedRowCount + rows.length - points.length, readingNote: csvReadingNote(table) };
}

export function parseTrack(name: string, text: string): ParsedTrack {
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext === 'gpx') return { name, points: parseGpx(text), skippedRowCount: 0, readingNote: '' };
  if (ext === 'kml') return { name, points: parseKml(text), skippedRowCount: 0, readingNote: '' };
  if (ext === 'csv') return parseCsvTrack(name, text);
  throw new Error(`unsupported track format: ${ext}`);
}
