import type { VoxelProvider } from 'cesium';
import { sampleRamp } from '../../raster/renderer';
import type { ColorRamp } from '../../raster/types';
import { COLOR_RAMPS, GRADUATED_RAMP, rampColor, type LegendEntry } from '../symbology/symbology';

export interface VoxelStyle {
  variable: string;
  minimum: number;
  maximum: number;
  ramp: ColorRamp;
}

const RAMP_SAMPLES = 9;
const LEGEND_SAMPLES = 5;
const SIGNIFICANT_DIGITS = 6;

export function requireRange(provider: VoxelProvider, variable: string): { minimum: number; maximum: number } {
  const index = provider.names.indexOf(variable);
  const minimum = provider.minimumValues?.[index]?.[0];
  const maximum = provider.maximumValues?.[index]?.[0];
  if (minimum === undefined || maximum === undefined) {
    throw new Error(`The voxel tileset has no value range for ${variable}.`);
  }
  return { minimum, maximum };
}

export function fullRangeStyle(
  provider: VoxelProvider,
  variable: string = provider.names[0],
  ramp: ColorRamp = GRADUATED_RAMP,
): VoxelStyle {
  return { variable, ...requireRange(provider, variable), ramp };
}

function voxelStyleProblem(style: VoxelStyle, provider: VoxelProvider): string | null {
  if (!provider.names.includes(style.variable)) {
    return `This grid has no variable ${style.variable}. It has ${provider.names.join(', ')}.`;
  }
  if (!Number.isFinite(style.minimum) || !Number.isFinite(style.maximum)) {
    return 'A value range needs two numbers.';
  }
  if (style.minimum > style.maximum) {
    return 'The lowest value of the range is above the highest.';
  }
  return COLOR_RAMPS.includes(style.ramp) ? null : `There is no palette ${style.ramp}.`;
}

export function usableVoxelStyle(style: VoxelStyle | undefined, provider: VoxelProvider): VoxelStyle {
  // project files and live map peers can hold any value here
  return style && voxelStyleProblem(style, provider) === null ? style : fullRangeStyle(provider);
}

// glsl refuses an integer literal where a float is needed
const glslFloat = (value: number) => (Number.isInteger(value) ? value.toFixed(1) : String(value));

export function voxelShaderText(style: VoxelStyle, provider: VoxelProvider): string {
  const problem = voxelStyleProblem(style, provider);
  if (problem !== null) throw new Error(problem);
  const colors = Array.from({ length: RAMP_SAMPLES }, (_, index) =>
    sampleRamp(style.ramp, index / (RAMP_SAMPLES - 1)).slice(0, 3),
  ).map((channels) => `vec3(${channels.map((channel) => glslFloat(channel / 255)).join(', ')})`);
  const mixes = colors
    .slice(1)
    .map((color, index) => `  color = mix(color, ${color}, clamp(place - ${glslFloat(index)}, 0.0, 1.0));`);
  // a grid with one value has a range of no width
  const width = style.maximum > style.minimum ? style.maximum - style.minimum : 1;
  return `void fragmentMain(FragmentInput fsInput, inout czm_modelMaterial material) {
  float value = fsInput.metadata.${style.variable};
  float place = (value - ${glslFloat(style.minimum)}) / ${glslFloat(width)} * ${glslFloat(RAMP_SAMPLES - 1)};
  vec3 color = ${colors[0]};
${mixes.join('\n')}
  material.diffuse = color;
  material.alpha = value >= ${glslFloat(style.minimum)} && value <= ${glslFloat(style.maximum)} ? 1.0 : 0.0;
}`;
}

export function formatVoxelValue(value: number): string {
  return String(Number(value.toPrecision(SIGNIFICANT_DIGITS)));
}

export function voxelLegend({ minimum, maximum, ramp }: VoxelStyle): LegendEntry[] {
  return Array.from({ length: LEGEND_SAMPLES }, (_, index) => {
    const position = index / (LEGEND_SAMPLES - 1);
    return {
      color: rampColor(ramp, position),
      label: formatVoxelValue(minimum + position * (maximum - minimum)),
    };
  });
}
