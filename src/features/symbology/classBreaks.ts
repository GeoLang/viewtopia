import type { ColorRamp } from '../../raster/types';
import type { AgentLayer } from '../../store/agentLayers';
import { completeFeatures } from '../featureDisplay/featureFilter';
import initializeWasm, {
  naturalBreaks,
  standardDeviationBreaks,
} from './class-breaks-wasm/jung_classification_wasm';
import {
  buildGraduated,
  graduatedFromBreaks,
  isStatisticalMethod,
  numericValues,
  type BreakMethod,
  type GraduatedSymbology,
  type StatisticalBreakMethod,
} from './symbology';

const DEVIATIONS_EACH_SIDE = 2;

let initialization: ReturnType<typeof initializeWasm> | null = null;

export function statisticalBreaks(
  numbers: number[],
  method: StatisticalBreakMethod,
  classes: number,
): number[] {
  const values = Float64Array.from(numbers);
  const min = values.reduce((least, value) => Math.min(least, value), Infinity);
  const max = values.reduce((most, value) => Math.max(most, value), -Infinity);
  const starts =
    method === 'natural'
      ? naturalBreaks(values, classes)
      : standardDeviationBreaks(values, DEVIATIONS_EACH_SIDE);
  return [min, ...starts.filter((start) => start > min && start <= max)];
}

export async function classifyGraduated(
  layer: AgentLayer,
  field: string,
  method: BreakMethod,
  classes: number,
  ramp: ColorRamp,
): Promise<GraduatedSymbology | null> {
  if (!isStatisticalMethod(method)) return buildGraduated(layer, field, method, classes, ramp);
  initialization ??= initializeWasm({
    module_or_path: new URL(
      './class-breaks-wasm/jung_classification_wasm_bg.wasm',
      import.meta.url,
    ),
  });
  await initialization;
  const numbers = numericValues(completeFeatures(layer), field);
  if (new Set(numbers).size < 2) return null;
  return graduatedFromBreaks(field, method, ramp, statisticalBreaks(numbers, method, classes));
}
