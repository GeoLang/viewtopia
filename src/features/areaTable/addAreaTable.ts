import { featuresBounds, type LayerBounds } from '../../hooks/agentLayerBounds';
import { addAreaLayer } from '../statistics/addAreaLayer';
import type { Outline } from '../statistics/areas';
import { cellNumber, type AreaRow, type AreaTable, type TableColumn } from './areaTable';

// islands far away and areas across the 180th meridian widen the bounds of a country
function mainPart(bounds: LayerBounds, view: LayerBounds): LayerBounds {
  const west = Math.max(bounds[0], view[0]);
  const south = Math.max(bounds[1], view[1]);
  const east = Math.min(bounds[2], view[2]);
  const north = Math.min(bounds[3], view[3]);
  return west < east && south < north ? [west, south, east, north] : bounds;
}

function cellValues({ columns }: AreaTable, cells: string[], codeColumn: number): Record<string, string | number> {
  return Object.fromEntries(
    columns.flatMap(({ index, name, isNumeric }) => {
      const cell = cells[index];
      if (!cell) return [];
      return [[name, isNumeric && index !== codeColumn ? (cellNumber(cell) ?? cell) : cell]];
    }),
  );
}

interface AreaTableLayer {
  table: AreaTable;
  codeColumn: number;
  valueColumn: TableColumn;
  name: string;
  credit: string;
  drawn: { row: AreaRow; outline: Outline }[];
  view: LayerBounds;
}

export function addAreaTable({ table, codeColumn, valueColumn, name, credit, drawn, view }: AreaTableLayer): void {
  const features = drawn.map(
    ({ row, outline }): GeoJSON.Feature => ({
      type: 'Feature',
      geometry: outline.geometry,
      properties: { ...outline.properties, ...cellValues(table, row.cells, codeColumn) },
    }),
  );
  const bounds = featuresBounds(features);
  addAreaLayer({ name, attribution: credit, features, valueField: valueColumn.name, view: bounds ? mainPart(bounds, view) : view });
}
