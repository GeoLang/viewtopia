import type { ThresholdOp } from './types';

export const THRESHOLD_CHOICES: { value: ThresholdOp; label: string }[] = [
  { value: 'gt', label: 'Above' },
  { value: 'lt', label: 'Below' },
];

export function thresholdLabel(op: ThresholdOp, value: number): string {
  return `${op === 'gt' ? 'above' : 'below'} ${value}`;
}
