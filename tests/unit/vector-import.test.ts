// @vitest-environment node
import { mkdtempSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import * as duckdb from '@duckdb/duckdb-wasm/blocking';
import { importVectorFiles, type VectorTarget } from '../../src/duckdb/importVector';

/**
 * The real spatial extension over real files. Everything but the browser
 * worker is the shipped code: the node-blocking bundle is injected as the
 * target, so the SQL, the CRS handling and the grouping are the live ones.
 */

const require = createRequire(import.meta.url);
const fixtures = join(dirname(fileURLToPath(import.meta.url)), '../fixtures/vector');
const bytes = (name: string) => readFileSync(join(fixtures, name));
const load = (name: string, as = name) => new File([bytes(name)], as);

let target: VectorTarget;
let conn: duckdb.DuckDBConnection;
const cwd = process.cwd();

beforeAll(async () => {
  // GDAL writes index and aux files next to the process, keep them out of the repo
  process.chdir(mkdtempSync(join(tmpdir(), 'viewtopia-vector-')));
  const db = await duckdb.createDuckDB(
    {
      mvp: { mainModule: require.resolve('@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm') },
      eh: { mainModule: require.resolve('@duckdb/duckdb-wasm/dist/duckdb-eh.wasm') },
    },
    new duckdb.ConsoleLogger(duckdb.LogLevel.ERROR),
    duckdb.NODE_RUNTIME,
  );
  await db.instantiate(() => {});
  conn = db.connect();
  conn.query('INSTALL spatial; LOAD spatial;');
  target = {
    conn,
    db: {
      // the browser's worker takes the buffer away too
      registerFileBuffer: (name, buffer) => {
        db.registerFileBuffer(name, buffer.slice());
        structuredClone(buffer.buffer, { transfer: [buffer.buffer as ArrayBuffer] });
      },
    },
  };
}, 120_000);

afterAll(() => process.chdir(cwd));

afterEach(() => {
  for (const row of conn.query('SHOW TABLES').toArray()) {
    conn.query(`DROP TABLE "${row.toJSON()['name']}"`);
  }
});

const count = (sql: string) => Number(conn.query(sql).toArray()[0].toJSON()['count_star()']);

describe('importVectorFiles', () => {
  it('reads every layer of a GeoPackage', async () => {
    const { layers, problems } = await importVectorFiles([load('places.gpkg')], target);
    expect(problems).toEqual([]);
    expect(layers.map((l) => l.name)).toEqual(['places', 'zones']);

    const places = layers[0];
    expect(places.geojson.features).toHaveLength(2);
    expect(places.geojson.features[0].properties?.['name']).toBe('alpha');
    expect(places.geojson.features[0].properties?.['pop']).toBe(10);
    expect(places.geojson.features[0].geometry).toEqual({
      type: 'Point',
      coordinates: [-9.13, 38.72],
    });
    expect(layers[1].geojson.features[0].geometry.type).toBe('Polygon');
  });

  it('reads a GeoPackage with gaps in its feature ids, in its CRS', async () => {
    const { layers, problems } = await importVectorFiles([load('feature-id-gaps.gpkg')], target);
    expect(problems).toEqual([]);
    expect(layers.map(({ name, tableName }) => [name, tableName])).toEqual([['roads', 'roads']]);
    const { features } = layers[0].geojson;
    expect(features.map(({ properties }) => properties)).toEqual([
      { fid: 1, lanes: 2, name: 'Quai' },
      { fid: 7, lanes: 4, name: null },
    ]);
    const [longitude, latitude] = (features[0].geometry as GeoJSON.LineString).coordinates[0];
    expect(longitude).toBeCloseTo(9, 6);
    expect(latitude).toBeCloseTo(45.15, 2);
    expect(count('SELECT count(*) FROM "roads"')).toBe(2);
  });

  it('leaves each imported layer queryable as a table', async () => {
    const { layers } = await importVectorFiles([load('places.gpkg')], target);
    expect(layers.map((l) => l.tableName)).toEqual(['places', 'zones']);
    expect(count('SELECT count(*) FROM "places"')).toBe(2);
    expect(count('SELECT count(*) FROM "zones"')).toBe(1);
  });

  it('groups a shapefile with its sidecars', async () => {
    const files = ['probe.shp', 'probe.dbf', 'probe.shx', 'probe.prj', 'probe.cpg'].map((n) =>
      load(n),
    );
    const { layers, problems } = await importVectorFiles(files, target);
    expect(problems).toEqual([]);
    expect(layers).toHaveLength(1);
    expect(layers[0].name).toBe('probe.shp');
    expect(layers[0].tableName).toBe('probe_shp');
    expect(layers[0].geojson.features).toHaveLength(1);
    expect(layers[0].geojson.features[0].properties?.['name']).toBe('Lisbon');
    expect(layers[0].geojson.features[0].geometry.type).toBe('Polygon');
  });

  it('reads a shapefile with Latin-1 text and no .cpg', async () => {
    const dbf = Buffer.from(bytes('probe.dbf').toString('latin1').replaceAll('Lisbon', 'Lisbo\u00e3'), 'latin1');
    const files = ['shp', 'shx', 'prj'].map((ext) => load(`probe.${ext}`, `latin.${ext}`));
    const { layers, problems } = await importVectorFiles([...files, new File([dbf], 'latin.dbf')], target);
    expect(problems).toEqual([]);
    expect(JSON.stringify(layers[0].geojson)).toContain('Lisbo\u00e3');
  });

  it('reads a shapefile with UTF-8 text and no .cpg', async () => {
    const dbf = Buffer.from(bytes('probe.dbf').toString('latin1').replaceAll('Lisbon', 'Lisb\u00c3\u00b3'), 'latin1');
    const files = ['shp', 'shx', 'prj'].map((ext) => load(`probe.${ext}`, `utf.${ext}`));
    const { layers, problems } = await importVectorFiles([...files, new File([dbf], 'utf.dbf')], target);
    expect(problems).toEqual([]);
    expect(JSON.stringify(layers[0].geojson)).toContain('Lisb\u00f3');
  });

  it('warns and imports geometry only when the .dbf is missing', async () => {
    // its own stem, so the .dbf registered by the test above is not picked up
    const files = ['shp', 'shx', 'prj'].map((ext) => load(`probe.${ext}`, `nodbf.${ext}`));
    const { layers, problems } = await importVectorFiles(files, target);
    expect(problems).toEqual([
      {
        file: 'nodbf.shp',
        message: 'no .dbf alongside it, imported without attributes',
        level: 'warning',
      },
    ]);
    expect(layers[0].geojson.features).toHaveLength(1);
    expect(layers[0].geojson.features[0].properties?.['name']).toBeUndefined();
    expect(layers[0].geojson.features[0].geometry.type).toBe('Polygon');
  });

  it('unpacks a zipped shapefile', async () => {
    const { layers, problems } = await importVectorFiles([load('probe-shp.zip')], target);
    expect(problems).toEqual([]);
    expect(layers).toHaveLength(1);
    expect(layers[0].name).toBe('probe.shp');
    expect(layers[0].geojson.features[0].properties?.['name']).toBe('Lisbon');
  });

  it('reports no problem for the files arcgis adds to a zipped shapefile, and does for other data', async () => {
    const entries = Object.fromEntries(['shp', 'shx', 'prj', 'dbf'].map((ext) => [`sites.${ext}`, new Uint8Array(bytes(`probe.${ext}`))]));
    const empty = new Uint8Array();
    const zip = zipSync({ ...entries, 'sites.sbn': empty, 'sites.sbx': empty, 'sites.shp.xml': empty, 'readme.txt': empty, 'other.dgn': empty });
    const { layers, problems } = await importVectorFiles([new File([zip], 'sites.zip')], target);

    expect(layers).toHaveLength(1);
    expect(problems.map(({ file }) => file)).toEqual(['other.dgn']);
  });

  describe('shapefiles with one name', () => {
    const inMadrid = () => Buffer.from(bytes('probe.dbf').toString('latin1').replaceAll('Lisbon', 'Madrid'), 'latin1');
    const parcels = (folder: string, dbf: Buffer) => ({
      [`${folder}parcels.shp`]: new Uint8Array(bytes('probe.shp')),
      [`${folder}parcels.shx`]: new Uint8Array(bytes('probe.shx')),
      [`${folder}parcels.prj`]: new Uint8Array(bytes('probe.prj')),
      [`${folder}parcels.dbf`]: new Uint8Array(dbf),
    });
    const cityOf = (tableName: string) =>
      conn.query(`SELECT name FROM "${tableName}"`).toArray()[0].toJSON()['name'];

    it('keeps the attributes of each folder of a zip apart', async () => {
      const zip = zipSync({ ...parcels('2020/', bytes('probe.dbf')), ...parcels('2021/', inMadrid()) });
      const { layers, problems } = await importVectorFiles([new File([zip], 'parcels.zip')], target);

      expect(problems).toEqual([]);
      expect(layers.map((l) => [l.name, l.geojson.features[0].properties?.['name']])).toEqual([
        ['2020/parcels.shp', 'Lisbon'],
        ['2021/parcels.shp', 'Madrid'],
      ]);
      expect(layers.map((l) => cityOf(l.tableName))).toEqual(['Lisbon', 'Madrid']);
    });

    it('keeps two zips apart, in their attributes and in their tables', async () => {
      const zips = [
        new File([zipSync(parcels('', bytes('probe.dbf')))], '2020.zip'),
        new File([zipSync(parcels('', inMadrid()))], '2021.zip'),
      ];
      const { layers, problems } = await importVectorFiles(zips, target);

      expect(problems).toEqual([]);
      expect(layers.map((l) => l.tableName)).toEqual(['parcels_shp', 'parcels_shp_2']);
      expect(layers.map((l) => l.geojson.features[0].properties?.['name'])).toEqual(['Lisbon', 'Madrid']);
      expect(layers.map((l) => cityOf(l.tableName))).toEqual(['Lisbon', 'Madrid']);
    });
  });

  it('reprojects a shapefile whose .prj matches no EPSG code', async () => {
    const siteGrid =
      'PROJCS["Site_Grid",GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",0.0],PARAMETER["False_Northing",0.0],PARAMETER["Central_Meridian",10.5],PARAMETER["Scale_Factor",1.0],PARAMETER["Latitude_Of_Origin",50.25],UNIT["Meter",1.0]]';
    const files = [
      ...['shp', 'shx', 'dbf'].map((ext) => load(`probe.${ext}`, `site.${ext}`)),
      new File([siteGrid], 'site.prj'),
    ];
    const { layers, problems } = await importVectorFiles(files, target);

    expect(problems).toEqual([]);
    const geometry = layers[0].geojson.features[0].geometry;
    if (geometry.type !== 'Polygon') throw new Error('expected a polygon');
    // cs2cs of the first vertex, -9.2298356 38.6953276 read as metres
    const [lon, lat] = geometry.coordinates[0][0];
    expect(lon).toBeCloseTo(10.4998705906, 8);
    expect(lat).toBeCloseTo(50.2503478735, 8);
  });

  it('reads FlatGeobuf', async () => {
    const { layers, problems } = await importVectorFiles([load('probe.fgb')], target);
    expect(problems).toEqual([]);
    expect(layers[0].name).toBe('probe.fgb');
    expect(layers[0].geojson.features).toHaveLength(1);
    expect(layers[0].geojson.features[0].properties?.['display_name']).toBe('Lisbon, Portugal');
    expect(layers[0].geojson.features[0].geometry.type).toBe('Polygon');
  });

  it('reads GeoParquet', async () => {
    const { layers, problems } = await importVectorFiles([load('probe.parquet')], target);
    expect(problems).toEqual([]);
    expect(layers[0].tableName).toBe('probe_parquet');
    expect(layers[0].geojson.features).toHaveLength(1);
    expect(layers[0].geojson.features[0].properties?.['name']).toBe('Lisbon');
    expect(layers[0].geojson.features[0].geometry.type).toBe('Polygon');
  });

  it('reprojects a non-4326 source to lon/lat', async () => {
    const { layers } = await importVectorFiles([load('webmercator.fgb')], target);
    const geometry = layers[0].geojson.features[0].geometry;
    if (geometry.type !== 'Point') throw new Error('expected a point');
    const [lon, lat] = geometry.coordinates;
    expect(lon).toBeCloseTo(-9.13, 6);
    expect(lat).toBeCloseTo(38.72, 6);
  });

  it('escapes quotes in file names instead of running them', async () => {
    conn.query('CREATE OR REPLACE TABLE canary AS SELECT 1 AS x');
    const evil = "evil'; DROP TABLE canary; --.fgb";
    const { layers, problems } = await importVectorFiles([load('probe.fgb', evil)], target);
    expect(problems).toEqual([]);
    expect(layers[0].name).toBe(evil);
    expect(layers[0].geojson.features).toHaveLength(1);
    expect(count('SELECT count(*) FROM canary')).toBe(1);
  });

  it('reports an unreadable file without dropping the rest of the batch', async () => {
    const broken = new File([new Uint8Array([1, 2, 3, 4])], 'broken.fgb');
    const { layers, problems } = await importVectorFiles([broken, load('probe.fgb')], target);
    expect(layers.map((l) => l.name)).toEqual(['probe.fgb']);
    expect(problems).toHaveLength(1);
    expect(problems[0].file).toBe('broken.fgb');
    expect(problems[0].level).toBe('error');
  });

  it('flags a sidecar dropped without its shapefile', async () => {
    const { layers, problems } = await importVectorFiles([load('probe.dbf')], target);
    expect(layers).toEqual([]);
    expect(problems).toEqual([
      { file: 'probe.dbf', message: 'needs the matching .shp', level: 'error' },
    ]);
  });
});
