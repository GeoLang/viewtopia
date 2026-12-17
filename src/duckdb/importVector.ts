/**
 * Binary vector imports through the DuckDB spatial extension: GeoPackage,
 * Shapefile (loose or zipped), FlatGeobuf and GeoParquet, all read from
 * in-memory buffers so nothing leaves the browser.
 */
import { unzipSync } from 'fflate';
import type { Feature, FeatureCollection, Geometry } from 'geojson';
import { randomUuid } from '../lib/randomUuid';
import { getConnection, getDb } from './worker';

export interface ImportedLayer {
  name: string;
  geojson: FeatureCollection;
  tableName: string;
}

export interface ImportProblem {
  file: string;
  message: string;
  level: 'error' | 'warning';
}

export interface VectorImport {
  layers: ImportedLayer[];
  problems: ImportProblem[];
}

interface RowsLike {
  toArray(): { toJSON(): Record<string, unknown> }[];
}

interface DbLike {
  registerFileBuffer(name: string, buffer: Uint8Array): void | Promise<void>;
}

interface ConnLike {
  query(sql: string): RowsLike | Promise<RowsLike>;
}

/** DuckDB handles, injectable so tests can drive the node bundle directly. */
export interface VectorTarget {
  db: DbLike;
  conn: ConnLike;
}

interface SourceFile {
  /** file name, with its folder when it came out of a zip */
  name: string;
  /** name of the zip it came out of, null for a loose file */
  archive: string | null;
  bytes: Uint8Array;
}

interface ImportJob {
  source: SourceFile;
  sidecars: SourceFile[];
}

const SIDECAR_EXTS = ['dbf', 'shx', 'prj', 'cpg'];
const READER_EXTS = ['gpkg', 'shp', 'fgb', 'parquet', 'geoparquet'];
const GEOM_ALIAS = '__geom__';

function extOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
}

function stemOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? name : name.slice(0, dot);
}

function literal(value: string): string {
  return value.replace(/'/g, "''");
}

function ident(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function slug(name: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'layer';
}

async function rowsOf(target: VectorTarget, sql: string): Promise<Record<string, unknown>[]> {
  const result = await target.conn.query(sql);
  return result.toArray().map((row) => row.toJSON());
}

async function readSources(files: File[], problems: ImportProblem[]): Promise<SourceFile[]> {
  const sources: SourceFile[] = [];
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (extOf(file.name) !== 'zip') {
      sources.push({ name: file.name, archive: null, bytes });
      continue;
    }
    let entries: Record<string, Uint8Array>;
    try {
      entries = unzipSync(bytes);
    } catch {
      problems.push({ file: file.name, message: 'not a readable zip', level: 'error' });
      continue;
    }
    for (const [path, entry] of Object.entries(entries)) {
      const isFolder = path.endsWith('/');
      if (isFolder || path.startsWith('__MACOSX/')) continue;
      sources.push({ name: path, archive: file.name, bytes: entry });
    }
  }
  return sources;
}

function shapefileKey(source: SourceFile): string {
  return JSON.stringify([source.archive, stemOf(source.name)]);
}

function groupJobs(sources: SourceFile[], problems: ImportProblem[]): ImportJob[] {
  const shapefiles = new Set(
    sources.filter((s) => extOf(s.name) === 'shp').map((s) => shapefileKey(s)),
  );
  const jobs: ImportJob[] = [];
  for (const source of sources) {
    const ext = extOf(source.name);
    if (READER_EXTS.includes(ext)) {
      const sidecars =
        ext === 'shp'
          ? sources.filter(
              (s) => shapefileKey(s) === shapefileKey(source) && SIDECAR_EXTS.includes(extOf(s.name)),
            )
          : [];
      jobs.push({ source, sidecars });
    } else if (SIDECAR_EXTS.includes(ext)) {
      if (!shapefiles.has(shapefileKey(source)))
        problems.push({ file: source.name, message: 'needs the matching .shp', level: 'error' });
    } else {
      problems.push({ file: source.name, message: `unsupported format: .${ext}`, level: 'error' });
    }
  }
  return jobs;
}

function readerSql(registeredName: string, layer: string | null): string {
  const ext = extOf(registeredName);
  if (ext === 'parquet' || ext === 'geoparquet') return `read_parquet('${registeredName}')`;
  if (layer) return `ST_Read('${registeredName}', layer='${literal(layer)}')`;
  return `ST_Read('${registeredName}')`;
}

async function gpkgLayers(
  target: VectorTarget,
  registeredName: string,
): Promise<(string | null)[]> {
  const rows = await rowsOf(
    target,
    `SELECT unnest(layers).name AS name FROM st_read_meta('${registeredName}')`,
  );
  const names = rows.map((row) => row['name']).filter((n): n is string => typeof n === 'string');
  return names.length > 0 ? names : [null];
}

const LON_LAT_CRS = ['EPSG:4326', 'OGC:CRS84'];

/**
 * The reader reports its CRS in the column type, e.g. GEOMETRY('EPSG:3857'), or
 * as PROJJSON when no code matches it.
 */
function crsOf(columnType: string): string | null {
  const quoted = /^GEOMETRY\('(.+)'\)$/s.exec(columnType)?.[1];
  return quoted?.replaceAll("''", "'") ?? null;
}

export function lonLatGeometry(quotedColumn: string, columnType: string): string {
  const crs = crsOf(columnType);
  if (!crs || LON_LAT_CRS.includes(crs)) return quotedColumn;
  // always_xy keeps EPSG:4326 output in lon/lat instead of PROJ's lat/lon
  return `ST_Transform(${quotedColumn}, '${literal(crs)}', 'EPSG:4326', always_xy := true)`;
}

function toFeatures(rows: Record<string, unknown>[]): Feature[] {
  const features: Feature[] = [];
  for (const row of rows) {
    const raw = row[GEOM_ALIAS];
    if (typeof raw !== 'string') continue;
    let geometry: Geometry;
    try {
      geometry = JSON.parse(raw) as Geometry;
    } catch {
      continue;
    }
    const properties: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row)) {
      if (key === GEOM_ALIAS) continue;
      properties[key] = typeof value === 'bigint' ? Number(value) : value;
    }
    features.push({ type: 'Feature', geometry, properties });
  }
  return features;
}

async function unusedTableName(target: VectorTarget, name: string): Promise<string> {
  const rows = await rowsOf(target, 'SELECT lower(table_name) AS name FROM information_schema.tables');
  const used = new Set(rows.map((row) => row['name']));
  const wanted = slug(name);
  let tableName = wanted;
  for (let suffix = 2; used.has(tableName); suffix++) tableName = `${wanted}_${suffix}`;
  return tableName;
}

async function readLayer(
  target: VectorTarget,
  registeredName: string,
  name: string,
  layer: string | null,
): Promise<ImportedLayer> {
  const reader = readerSql(registeredName, layer);
  const columns = await rowsOf(target, `DESCRIBE SELECT * FROM ${reader}`);
  const geomColumn = columns.find(
    (c) => typeof c['column_type'] === 'string' && c['column_type'].startsWith('GEOMETRY'),
  );
  const geomName = geomColumn?.['column_name'];
  if (typeof geomName !== 'string') throw new Error('no geometry column');

  const quoted = ident(geomName);
  const geomExpr = lonLatGeometry(quoted, String(geomColumn?.['column_type']));

  const rows = await rowsOf(
    target,
    `SELECT * EXCLUDE (${quoted}), ST_AsGeoJSON(${geomExpr}) AS ${GEOM_ALIAS} FROM ${reader} AS _t`,
  );
  const tableName = await unusedTableName(target, name);
  await target.conn.query(`CREATE TABLE ${ident(tableName)} AS SELECT * FROM ${reader}`);
  return {
    name,
    tableName,
    geojson: { type: 'FeatureCollection', features: toFeatures(rows) },
  };
}

async function runJob(
  target: VectorTarget,
  job: ImportJob,
  problems: ImportProblem[],
): Promise<ImportedLayer[]> {
  // GDAL finds sidecars by stem, and an earlier import can have registered the same file name
  const registeredStem = randomUuid();
  const registeredName = `${registeredStem}.${extOf(job.source.name)}`;
  for (const file of [job.source, ...job.sidecars]) {
    await target.db.registerFileBuffer(`${registeredStem}.${extOf(file.name)}`, file.bytes);
  }
  if (extOf(job.source.name) === 'shp' && !job.sidecars.some((s) => extOf(s.name) === 'dbf')) {
    problems.push({
      file: job.source.name,
      message: 'no .dbf alongside it, imported without attributes',
      level: 'warning',
    });
  }
  const layers =
    extOf(job.source.name) === 'gpkg' ? await gpkgLayers(target, registeredName) : [null];
  const imported: ImportedLayer[] = [];
  for (const layer of layers) {
    imported.push(await readLayer(target, registeredName, layer ?? job.source.name, layer));
  }
  return imported;
}

/** Import binary vector files. One bad file is reported and the rest still import. */
export async function importVectorFiles(
  files: File[],
  target?: VectorTarget,
): Promise<VectorImport> {
  const problems: ImportProblem[] = [];
  const sources = await readSources(files, problems);
  const jobs = groupJobs(sources, problems);
  if (jobs.length === 0) return { layers: [], problems };

  const handle = target ?? { db: await getDb(), conn: await getConnection() };
  const layers: ImportedLayer[] = [];
  for (const job of jobs) {
    try {
      layers.push(...(await runJob(handle, job, problems)));
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'could not be read';
      problems.push({ file: job.source.name, message: reason, level: 'error' });
    }
  }
  return { layers, problems };
}
