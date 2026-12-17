// @vitest-environment node
import { mkdtempSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as duckdb from '@duckdb/duckdb-wasm/blocking';

const { engine } = vi.hoisted(() => ({
  engine: {} as { conn: { query(sql: string): unknown } },
}));
vi.mock('../../src/duckdb/worker', () => ({
  getConnection: async () => ({ query: async (sql: string) => engine.conn.query(sql) }),
  getDb: async () => ({}),
  close: async () => {},
}));

import { importVectorFiles } from '../../src/duckdb/importVector';
import { runSqlQuery } from '../../src/duckdb/sqlCommand';
import { useAgentLayerStore } from '../../src/store/agentLayers';

const require = createRequire(import.meta.url);
const fixtures = join(dirname(fileURLToPath(import.meta.url)), '../fixtures/vector');
const cwd = process.cwd();
let db: duckdb.DuckDB;
let conn: duckdb.DuckDBConnection;

beforeAll(async () => {
  process.chdir(mkdtempSync(join(tmpdir(), 'viewtopia-sql-query-')));
  db = await duckdb.createDuckDB(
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
  engine.conn = conn;
  // node has neither, and the command dispatches on one and reads a colour through the other
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', { createElement: () => ({ style: {} }) });
}, 120_000);

afterAll(() => {
  process.chdir(cwd);
  vi.unstubAllGlobals();
});

const drawnFeatures = () =>
  useAgentLayerStore.getState().layers.flatMap((layer) => layer.geojson.features);

describe('sql_query against the real engine', () => {
  beforeEach(() => useAgentLayerStore.setState({ layers: [], generation: 0 }));

  it('draws a GEOMETRY column', async () => {
    const { text } = await runSqlQuery({
      sql: "SELECT 'depot' AS name, ST_Point(7.5, 46.5) AS geom;",
    });

    expect(drawnFeatures().map((feature) => feature.geometry)).toEqual([
      { type: 'Point', coordinates: [7.5, 46.5] },
    ]);
    expect(text).toContain('name: depot');
    expect(text).toContain('Drew 1 features as "SQL result".');
  });

  it('draws a column of WKT text', async () => {
    await runSqlQuery({ sql: "SELECT 'POINT (7.5 46.5)' AS wkt" });

    expect(drawnFeatures().map((feature) => feature.geometry)).toEqual([
      { type: 'Point', coordinates: [7.5, 46.5] },
    ]);
  });

  it('draws an imported projected table in longitude and latitude', async () => {
    const file = new File([readFileSync(join(fixtures, 'webmercator.fgb'))], 'webmercator.fgb');
    const { layers } = await importVectorFiles([file], { db, conn });

    await runSqlQuery({ sql: `SELECT * FROM "${layers[0].tableName}"` });

    const [geometry] = drawnFeatures().map((feature) => feature.geometry);
    if (geometry.type !== 'Point') throw new Error('expected a point');
    expect(geometry.coordinates[0]).toBeCloseTo(-9.13, 6);
    expect(geometry.coordinates[1]).toBeCloseTo(38.72, 6);
  });

  it('writes counts, decimals and dates as a person reads them', async () => {
    const { text } = await runSqlQuery({
      sql: `SELECT city, count(*) AS parcels, sum(hectares) AS total, max(sold) AS sold
            FROM (VALUES ('Bern', 1.25, DATE '2026-01-05'),
                         ('Bern', 2.50, DATE '2026-03-09'),
                         ('Thun', 4.00, DATE '2025-12-31')) AS sales(city, hectares, sold)
            GROUP BY city ORDER BY city`,
    });

    expect(text).toBe(
      '2 rows:\n' +
        'city: Bern, parcels: 2, total: 3.75, sold: 2026-03-09\n' +
        'city: Thun, parcels: 1, total: 4, sold: 2025-12-31',
    );
    expect(drawnFeatures()).toEqual([]);
  });

  it('runs a statement that changes data once', async () => {
    await runSqlQuery({ sql: 'CREATE TABLE wards (id INTEGER)' });
    const inserted = await runSqlQuery({ sql: 'INSERT INTO wards VALUES (1), (2)' });
    const counted = await runSqlQuery({ sql: 'SELECT count(*) AS wards FROM wards' });

    expect(inserted.text).not.toContain('not drawn');
    expect(counted.text).toBe('1 row:\nwards: 2');
  });
});
