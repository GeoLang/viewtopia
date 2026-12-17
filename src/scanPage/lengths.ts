export const METRES_PER_FOOT = 0.3048;

const UNIT_NAMES = [
  { metres: 1, name: 'm' },
  { metres: METRES_PER_FOOT, name: 'ft' },
  { metres: 1200 / 3937, name: 'US ft' },
];

export function unitName(metresPerUnit: number): string {
  const unit = UNIT_NAMES.find(({ metres }) => Math.abs(metres - metresPerUnit) < 1e-9);
  return unit?.name ?? `units of ${metresPerUnit} m`;
}

export function lengthText(metres: number): string {
  return `${metres.toFixed(2)} m (${(metres / METRES_PER_FOOT).toFixed(2)} ft)`;
}

export interface Distance {
  straight: number;
  horizontal: number;
  vertical: number;
}

export function distanceBetween(from: readonly number[], to: readonly number[]): Distance {
  const [x, y, z] = to.map((value, axis) => value - from[axis]);
  return { straight: Math.hypot(x, y, z), horizontal: Math.hypot(x, y), vertical: z };
}

