import { outlineOfLayer } from '../rasterTools/layerShapes';
import type { NumberText } from '../rasterTools/settings';
import type { CellStatistic, GroundSettings, KeptSide, ScanProduct } from './scanOps';

export const RESULTS = {
  terrain_model: { label: 'Terrain model', text: 'Heights of the ground, without buildings and trees.' },
  surface_model: { label: 'Surface model', text: 'The highest point of each cell, with buildings and trees.' },
  above_ground: {
    label: 'Height above ground',
    text: 'How high points are above the ground. The highest gives the height of trees and buildings.',
  },
  heights: { label: 'Statistic per cell', text: 'Number of points in each cell, or a statistic of their heights.' },
  cleaned_scan: { label: 'Cleaned scan', text: 'A new point cloud, after the steps you choose.' },
  cut_scan: {
    label: 'Cut or joined scan',
    text: 'The points inside or outside an outline, or several scans together, as one LAZ file.',
  },
};
export type ResultKind = keyof typeof RESULTS;

export const KEPT_SIDES: Record<KeptSide, string> = {
  inside: 'Points inside the outline',
  outside: 'Points outside the outline',
};

export const STATISTICS = {
  highest: 'Highest',
  lowest: 'Lowest',
  mean: 'Mean',
  percentile: 'Percentile',
  standard_deviation: 'Standard deviation',
  points: 'Number of points',
};
export type StatisticKind = keyof typeof STATISTICS;

// the classes of the LAS format that nearly all scans use
export const CLASSES = [
  { value: '1', label: 'Unassigned' },
  { value: '2', label: 'Ground' },
  { value: '3', label: 'Low vegetation' },
  { value: '4', label: 'Medium vegetation' },
  { value: '5', label: 'High vegetation' },
  { value: '6', label: 'Building' },
  { value: '9', label: 'Water' },
  { value: '10', label: 'Rail' },
  { value: '11', label: 'Road' },
  { value: '17', label: 'Bridge' },
];

export interface ScanSettings {
  statistic: StatisticKind;
  percentile: NumberText;
  widestObject: NumberText;
  steepestSlope: NumberText;
  largestGap: NumberText;
  removesStrayPoints: boolean;
  strayDeviations: NumberText;
  findsGround: boolean;
  keptClasses: string[];
  spacing: NumberText;
  photo: string | null;
  joinedWith: string[];
  // empty without an outline
  outlineLayer: string;
  keep: KeptSide;
}

export const FIRST_SETTINGS: ScanSettings = {
  statistic: 'highest',
  percentile: 95,
  widestObject: 33,
  steepestSlope: 15,
  largestGap: 50,
  removesStrayPoints: true,
  strayDeviations: 4,
  findsGround: true,
  keptClasses: [],
  spacing: '',
  photo: null,
  joinedWith: [],
  outlineLayer: '',
  keep: 'inside',
};

export function usesGroundFilter(result: ResultKind, settings: ScanSettings): boolean {
  return result === 'terrain_model' || result === 'above_ground' || (result === 'cleaned_scan' && settings.findsGround);
}

export function usesGaps(result: ResultKind): boolean {
  return result === 'terrain_model' || result === 'surface_model' || result === 'above_ground';
}

const isWithin = (value: NumberText, lowest: number, highest: number) =>
  value !== '' && Number(value) >= lowest && Number(value) <= highest;

export function settingsProblem(result: ResultKind, settings: ScanSettings): string | null {
  if (usesGroundFilter(result, settings)) {
    if (!isWithin(settings.widestObject, 3, 200)) return 'The widest building takes 3 to 200 m.';
    if (!isWithin(settings.steepestSlope, 1, 300)) return 'The steepest ground takes 1 to 300 %.';
  }
  if (usesGaps(result) && !isWithin(settings.largestGap, 0, 200)) return 'The gaps to fill take 0 to 200 m.';
  const hasPercentile = result === 'heights' || result === 'above_ground';
  if (hasPercentile && settings.statistic === 'percentile' && !isWithin(settings.percentile, 0, 100)) {
    return 'The percentile takes 0 to 100.';
  }
  if (result === 'cut_scan' && !settings.outlineLayer && settings.joinedWith.length === 0) {
    return 'Pick an outline, or scans to join.';
  }
  if (result !== 'cleaned_scan') return null;
  if (settings.removesStrayPoints && !isWithin(settings.strayDeviations, 0.5, 20)) {
    return 'The standard deviations take 0.5 to 20.';
  }
  if (settings.spacing !== '' && !isWithin(settings.spacing, 0.01, 100)) return 'The thinning takes 0.01 to 100 m.';
  const hasStep =
    settings.removesStrayPoints ||
    settings.findsGround ||
    settings.keptClasses.length > 0 ||
    settings.spacing !== '' ||
    settings.photo !== null;
  return hasStep ? null : 'Choose at least one step.';
}

export function productOf(result: ResultKind, settings: ScanSettings): ScanProduct {
  const ground: GroundSettings = {
    widest_object: Number(settings.widestObject),
    steepest_slope_percent: Number(settings.steepestSlope),
  };
  const largestGap = Number(settings.largestGap);
  if (result === 'terrain_model') return { kind: result, ground, largest_gap: largestGap };
  if (result === 'surface_model') return { kind: result, largest_gap: largestGap };
  if (result === 'cleaned_scan') {
    return {
      kind: result,
      stray_beyond_deviations: settings.removesStrayPoints ? Number(settings.strayDeviations) : null,
      ground: settings.findsGround ? ground : null,
      kept_classes: settings.keptClasses.map(Number),
      spacing: settings.spacing === '' ? null : Number(settings.spacing),
      colors_from: settings.photo,
    };
  }
  if (result === 'cut_scan') {
    return {
      kind: result,
      joined_with: settings.joinedWith,
      outline: settings.outlineLayer ? outlineOfLayer(settings.outlineLayer) : null,
      keep: settings.keep,
    };
  }
  const statistic: CellStatistic =
    settings.statistic === 'percentile' ? { percentile: Number(settings.percentile) } : settings.statistic;
  return { kind: 'heights', statistic, above_ground: result === 'above_ground', ground, largest_gap: largestGap };
}
