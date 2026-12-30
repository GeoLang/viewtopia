import { expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import type { LonLat, RasterOp } from '../../src/features/rasterTools/rasterOps';
import { SettingField } from '../../src/features/rasterTools/SettingField';
import {
  emptyRow,
  firstProblem,
  firstValues,
  rowColumns,
  sentSettings,
  settingShape,
  type SettingShape,
  type SettingValue,
} from '../../src/features/rasterTools/settings';
import served from './fixtures/raster-ops.json';

window.matchMedia = vi.fn().mockReturnValue({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const OPS = served.ops as unknown as RasterOp[];
const PLACE: LonLat = [7.65, 46.64];

const CONTROL_ROLE: Record<Exclude<SettingShape, 'rows'>, string> = {
  number: 'textbox',
  choice: 'combobox',
  text: 'textbox',
  point: 'button',
  points: 'button',
  raster: 'combobox',
  outline: 'combobox',
  rasters: 'combobox',
  'layer-column': 'combobox',
  'layer-class': 'combobox',
};

function op(kind: string): RasterOp {
  const found = OPS.find((candidate) => candidate.kind === kind);
  if (!found) throw new Error(`${kind} is not in the served list`);
  return found;
}

it.each(OPS.map((served) => [served.kind, served] as const))('every setting of %s has a form field', (_kind, served) => {
  const values = firstValues(served);
  for (const [name, setting] of Object.entries(served.properties)) {
    const isTableToAddTo = settingShape(setting) === 'rows' && !served.required.includes(name);
    const { unmount } = render(
      <MantineProvider env="test">
        <SettingField setting={setting} isRequired={false} value={isTableToAddTo ? [emptyRow(setting)] : values[name]} onChange={() => {}} rasters={[]} />
      </MantineProvider>,
    );
    const shape = settingShape(setting);
    const titles = shape === 'rows' ? rowColumns(setting).map(([, column]) => `${column.title}, row 1`) : [setting.title];
    const role = shape === 'rows' ? 'textbox' : CONTROL_ROLE[shape];
    for (const title of titles) {
      const controls = screen.getAllByRole(role).map((control) => control.getAttribute('aria-label') ?? labelOf(control));
      expect(controls.some((label) => label.startsWith(title)), `${name}: ${controls}`).toBe(true);
    }
    unmount();
  }
});

function labelOf(control: HTMLElement): string {
  return document.querySelector(`label[for="${control.id}"]`)?.textContent ?? '';
}

const FILLED: [kind: string, values: Record<string, SettingValue>, sent: Record<string, unknown>][] = [
  ['viewshed', { observer: PLACE, radius: '3000' }, { observer: PLACE, height: 2, radius: 3000 }],
  ['walking_path', { starts: [PLACE], destination: PLACE }, { starts: [PLACE], destination: PLACE }],
  [
    'reclassify',
    { classes: [{ min: '-1.5', max: 10, value: 1 }] },
    { classes: [{ min: -1.5, max: 10, value: 1 }] },
  ],
  ['proximity', { values: [{ value: 80 }] }, { values: [{ value: 80 }] }],
  ['bandmath', { expr: 'b1 - b0' }, { expr: 'b1 - b0' }],
  ['cast', { dtype: 'u8' }, { dtype: 'u8' }],
  ['curve_number_runoff', { storm_depth_mm: 80, soil_group: 'B' }, { storm_depth_mm: 80, soil_group: 'B' }],
  [
    'basin_report',
    { outlet: PLACE, threshold: '500000', curve_number: 70, storm_depth_mm: 80 },
    { outlet: PLACE, snap_metres: 100, threshold: 500000, curve_number: 70, storm_depth_mm: 80 },
  ],
  ['combine', { other: 'terrain', op: 'subtract' }, { other: 'terrain', op: 'subtract' }],
  ['mosaic', { others: ['east', 'north'] }, { others: ['east', 'north'] }],
  ['height_change', { earlier: 'dem', error_limit: '0.1' }, { earlier: 'dem', error_limit: 0.1 }],
];

it.each(FILLED)('%s asks for its missing settings and sends numbers', (kind, values, sent) => {
  const chosen = op(kind);
  const empty = firstValues(chosen);
  expect(firstProblem(chosen, empty)).toMatch(/^(Fill in|Pick|Pick on the map): /);
  const filled = { ...empty, ...values };
  expect(firstProblem(chosen, filled)).toBeNull();
  expect(sentSettings(chosen, filled)).toEqual(sent);
});

it.each([
  ['focal', { radius: 51 }, 'Radius: 1 to 50.'],
  ['focal', { radius: 1.5 }, 'Radius takes a whole number.'],
  ['proximity', { values: [{ value: 1 }], maximum_distance: '-' }, 'Longest distance, all when empty is not a number.'],
  ['mask', { band: 0, valid_values: [{ value: 1 }, { value: '' }] }, 'Fill in: Values to keep, row 2, Value'],
])('%s with %o is not sent', (kind, values, problem) => {
  const chosen = op(kind);
  expect(firstProblem(chosen, { ...firstValues(chosen), ...values })).toBe(problem);
});
