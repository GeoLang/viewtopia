import { distinctValues } from '../features/symbology/symbology';
import { TOOLS, type ToolId } from './catalog';
import type { ToolOutput } from './engine';

export function shadeColumns(tool: ToolId, output: ToolOutput): string[] {
  if (output.kind !== 'features') return [];
  if (output.statistics?.report.method !== 'gwr') return [...(TOOLS[tool].shadeBy ?? [])];
  const { columns } = output.statistics;
  // the intercept has two significant values on almost any layer, and no variable to map
  const first =
    columns.find(
      (column) =>
        column.startsWith('gwr_significant_') &&
        column !== 'gwr_significant_intercept' &&
        distinctValues(output.geojson, column).length >= 2,
    ) ?? 'gwr_standardized_residual';
  return [first, ...columns.filter((column) => column !== first)];
}
