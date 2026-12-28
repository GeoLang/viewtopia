import { classedShapesOfLayer } from './classShapes';
import { outlineOfLayer, valuedShapesOfLayer, type LayerColumn } from './layerShapes';
import type { LonLat, NumberSetting, RasterOp, RasterOpSetting } from './rasterOps';

// a number stays text while it is typed, such as "0." or "-"
export type NumberText = number | string;
export type SettingRow = Record<string, NumberText>;
export type SettingValue = NumberText | LonLat | null | LonLat[] | SettingRow[] | string[] | LayerColumn;
export type SettingValues = Record<string, SettingValue>;

export type SettingShape =
  | 'number'
  | 'choice'
  | 'text'
  | 'point'
  | 'points'
  | 'rows'
  | 'raster'
  | 'rasters'
  | 'outline'
  | 'layer-column'
  | 'layer-class';

export function settingShape(setting: RasterOpSetting): SettingShape {
  if (setting['x-pick'] === 'point') return 'point';
  if (setting['x-pick'] === 'raster') return 'raster';
  if (setting['x-pick'] === 'polygons') return 'outline';
  if (setting['x-pick'] === 'features') return 'layer-column';
  if (setting['x-pick'] === 'class_features') return 'layer-class';
  if (setting.type === 'array' && setting.items?.['x-pick'] === 'raster') return 'rasters';
  if (setting.type === 'array' && setting.items?.['x-pick'] === 'point') return 'points';
  if (setting.type === 'array' && setting.items?.properties) return 'rows';
  if (setting.type === 'number' || setting.type === 'integer') return 'number';
  if (setting.type === 'string') return setting.enum ? 'choice' : 'text';
  throw new Error(`no form field takes the setting "${setting.title}"`);
}

export function rowColumns(setting: RasterOpSetting): [name: string, column: NumberSetting][] {
  return Object.entries(setting.items?.properties ?? {});
}

export function emptyRow(setting: RasterOpSetting): SettingRow {
  return Object.fromEntries(rowColumns(setting).map(([name]) => [name, '']));
}

function firstValue(setting: RasterOpSetting, isRequired: boolean): SettingValue {
  switch (settingShape(setting)) {
    case 'point':
    case 'layer-column':
    case 'layer-class':
      return null;
    case 'points':
    case 'rasters':
      return [];
    case 'rows':
      return isRequired ? [emptyRow(setting)] : [];
    default:
      return setting.default ?? '';
  }
}

export function firstValues(op: RasterOp): SettingValues {
  return Object.fromEntries(
    Object.entries(op.properties).map(([name, setting]) => [name, firstValue(setting, op.required.includes(name))]),
  );
}

interface NumberLimits {
  type: string;
  minimum?: number;
  maximum?: number;
}

export function limitsText({ minimum, maximum }: NumberLimits): string | undefined {
  const written = (value: number) => value.toLocaleString('en', { maximumFractionDigits: 10 });
  if (minimum !== undefined && maximum !== undefined) return `${written(minimum)} to ${written(maximum)}`;
  if (minimum !== undefined) return `At least ${written(minimum)}`;
  if (maximum !== undefined) return `At most ${written(maximum)}`;
  return undefined;
}

function numberProblem(label: string, limits: NumberLimits, text: NumberText): string | null {
  const value = Number(text);
  if (Number.isNaN(value)) return `${label} is not a number.`;
  if (limits.type === 'integer' && !Number.isInteger(value)) return `${label} takes a whole number.`;
  const { minimum = -Infinity, maximum = Infinity } = limits;
  return value < minimum || value > maximum ? `${label}: ${limitsText(limits)}.` : null;
}

function rowsProblem(setting: RasterOpSetting, rows: SettingRow[]): string | null {
  for (const [index, row] of rows.entries()) {
    for (const [name, column] of rowColumns(setting)) {
      const label = `${setting.title}, row ${index + 1}, ${column.title}`;
      if (row[name] === '') return `Fill in: ${label}`;
      const problem = numberProblem(label, column, row[name]);
      if (problem) return problem;
    }
  }
  return null;
}

function isEmpty(value: SettingValue): boolean {
  return value === null || value === '' || (Array.isArray(value) && value.length === 0);
}

const PICKED_IN_A_LIST: SettingShape[] = ['raster', 'rasters', 'outline', 'layer-column', 'layer-class'];

function classProblem({ minItems = 1 }: RasterOpSetting, picked: LayerColumn): string | null {
  if (picked.column === null) return 'Pick the column with the class.';
  const count = classedShapesOfLayer(picked).length;
  if (count >= minItems) return null;
  return `Give a class to at least ${minItems} ${minItems === 1 ? 'place' : 'places'}.`;
}

function settingProblem(setting: RasterOpSetting, value: SettingValue, isRequired: boolean): string | null {
  const shape = settingShape(setting);
  if (isEmpty(value)) {
    if (!isRequired) return null;
    if (shape === 'point' || shape === 'points') return `Pick on the map: ${setting.title}`;
    return PICKED_IN_A_LIST.includes(shape) ? `Pick: ${setting.title}` : `Fill in: ${setting.title}`;
  }
  if (shape === 'number') return numberProblem(setting.title, setting, value as NumberText);
  if (shape === 'layer-class') return classProblem(setting, value as LayerColumn);
  return shape === 'rows' ? rowsProblem(setting, value as SettingRow[]) : null;
}

export function firstProblem(op: RasterOp, values: SettingValues): string | null {
  for (const [name, setting] of Object.entries(op.properties)) {
    const problem = settingProblem(setting, values[name], op.required.includes(name));
    if (problem) return problem;
  }
  return null;
}

function sentValue(setting: RasterOpSetting, value: SettingValue): unknown {
  const shape = settingShape(setting);
  if (shape === 'number') return Number(value);
  if (shape === 'outline') return outlineOfLayer(value as string);
  if (shape === 'layer-column') return valuedShapesOfLayer(value as LayerColumn);
  if (shape === 'layer-class') return classedShapesOfLayer(value as LayerColumn);
  if (shape !== 'rows') return value;
  return (value as SettingRow[]).map((row) =>
    Object.fromEntries(Object.entries(row).map(([name, text]) => [name, Number(text)])),
  );
}

export function sentSettings(op: RasterOp, values: SettingValues): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(op.properties)
      .filter(([name]) => !isEmpty(values[name]))
      .map(([name, setting]) => [name, sentValue(setting, values[name])]),
  );
}
