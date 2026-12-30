export interface ValueRange {
  lowest: number;
  highest: number;
}

export type ReclassifyClass = { min: number; max: number; value: number };

export function equalClasses({ lowest, highest }: ValueRange, count: number): ReclassifyClass[] {
  const step = (highest - lowest) / count;
  const limit = (place: number) => Number((lowest + place * step).toPrecision(12));
  return Array.from({ length: count }, (_, index) => ({
    min: limit(index),
    // reclassify leaves out the upper limit of a class
    max: limit(index === count - 1 ? count + 0.001 : index + 1),
    value: index + 1,
  }));
}
