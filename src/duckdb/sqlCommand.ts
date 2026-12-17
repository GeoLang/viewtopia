/**
 * sql_query viewer command: run SQL against the shared in-browser DuckDB,
 * render any detected geometry as an agent layer (drawn by every renderer),
 * and answer with the first rows as text.
 */
import type { DataType, Decimal } from 'apache-arrow';
import { query, type QueryResult } from './index';
import { queryAsGeoJson, NoGeometryError } from './spatial';
import type { ActionResult } from '../actions/registry';
import { useAgentLayerStore } from '../store/agentLayers';
import { randomUuid } from '../lib/randomUuid';

export interface SqlResultSummary {
  sql: string;
  rowCount: number;
  columns: string[];
  sample: Record<string, unknown>[];
}

declare global {
  interface Window {
    __viewtopiaSqlResults?: SqlResultSummary[];
  }
}

const RING_SIZE = 20;
const SAMPLE_ROWS = 5;
const MAXIMUM_CELL_LENGTH = 200;

function stashResult(summary: SqlResultSummary): void {
  const buf = window.__viewtopiaSqlResults ?? [];
  buf.push(summary);
  if (buf.length > RING_SIZE) buf.splice(0, buf.length - RING_SIZE);
  window.__viewtopiaSqlResults = buf;
}

function cellText(value: unknown, type: DataType): string {
  if (value === null || value === undefined) return 'null';
  const typeName = String(type);
  if (typeName.startsWith('Decimal')) {
    // arrow decimals are whole numbers until valueOf gets the scale
    const decimal = value as { valueOf(scale: number): number };
    return String(decimal.valueOf((type as Decimal).scale));
  }
  if (typeName.startsWith('Date')) return new Date(value as number).toISOString().slice(0, 10);
  if (typeName.startsWith('Timestamp')) return new Date(value as number).toISOString();
  if (value instanceof Uint8Array) return `${value.length} bytes`;
  const text =
    typeof value === 'object'
      ? JSON.stringify(value, (_key, inner) => (typeof inner === 'bigint' ? String(inner) : inner))
      : String(value);
  return text.length > MAXIMUM_CELL_LENGTH ? `${text.slice(0, MAXIMUM_CELL_LENGTH)}...` : text;
}

function describeRows(result: QueryResult): string {
  if (result.rowCount === 0) return 'The query ran and returned no rows.';
  const fields = result.table.schema.fields;
  const lines = result.rows
    .slice(0, SAMPLE_ROWS)
    .map((row) => fields.map((f) => `${f.name}: ${cellText(row[f.name], f.type)}`).join(', '));
  const heading =
    result.rowCount > SAMPLE_ROWS
      ? `${result.rowCount} rows, the first ${SAMPLE_ROWS}:`
      : `${result.rowCount} ${result.rowCount === 1 ? 'row' : 'rows'}:`;
  return [heading, ...lines].join('\n');
}

/** Draw the query's geometry, answering what was drawn, or null when it has none. */
async function drawResult(sql: string, color: string, fit: boolean): Promise<string | null> {
  let geojson: GeoJSON.FeatureCollection;
  try {
    geojson = await queryAsGeoJson(sql);
  } catch (failure) {
    if (failure instanceof NoGeometryError) return null;
    const message = failure instanceof Error ? failure.message : String(failure);
    return `The result was not drawn on the map: ${message}`;
  }
  const id = randomUuid();
  const store = useAgentLayerStore.getState();
  store.addLayer({ id, name: 'SQL result', color, geojson }, fit);
  const drawn = useAgentLayerStore.getState().layers.find((layer) => layer.id === id);
  if (!drawn) {
    return 'The result was not drawn on the map: no geometry is inside longitude and latitude range.';
  }
  return `Drew ${drawn.geojson.features.length} features as "SQL result".`;
}

export async function runSqlQuery(params: Record<string, unknown>): Promise<ActionResult> {
  const sql = typeof params.sql === 'string' ? params.sql : '';
  const color = typeof params.color === 'string' ? params.color : '#3388ff';

  try {
    if (!sql.trim()) throw new Error('sql_query: missing sql param');
    const result = await query(sql);
    const summary: SqlResultSummary = {
      sql,
      rowCount: result.rowCount,
      columns: result.columns,
      sample: result.rows.slice(0, SAMPLE_ROWS),
    };
    stashResult(summary);
    window.dispatchEvent(new CustomEvent('viewtopia:sql_result', { detail: summary }));

    // duckdb answers INSERT, UPDATE and DELETE with one row holding a Count column
    const changedRows = result.columns.length === 1 && result.columns[0] === 'Count';
    const drawable = params.show_on_map !== false && result.rowCount > 0 && !changedRows;
    const drawn = drawable ? await drawResult(sql, color, params.fit !== false) : null;
    const rows = describeRows(result);
    return { text: drawn ? `${rows}\n${drawn}` : rows };
  } catch (failure) {
    const error = failure instanceof Error ? failure.message : String(failure);
    window.dispatchEvent(new CustomEvent('viewtopia:sql_error', { detail: { sql, error } }));
    throw failure;
  }
}
