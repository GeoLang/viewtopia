import type { Outline, OutlineEdition } from './areas';

interface AreaJoin<Row> {
  // an area with several outlines has one entry for each
  drawn: { row: Row; outline: Outline }[];
  matchedCount: number;
  unmatched: Row[];
}

export function joinByAreaCode<Row extends { areaCode: string }>(rows: Row[], outlines: Outline[]): AreaJoin<Row> {
  const rowOf = new Map(rows.map((row) => [row.areaCode, row]));
  const drawn = outlines.flatMap((outline) => {
    const row = rowOf.get(outline.code);
    return row ? [{ row, outline }] : [];
  });
  const matched = new Set(drawn.map(({ row }) => row.areaCode));
  return { drawn, matchedCount: matched.size, unmatched: [...rowOf.values()].filter(({ areaCode }) => !matched.has(areaCode)) };
}

export function joinBestEdition<Row extends { areaCode: string }>(rows: Row[], editions: OutlineEdition[]): AreaJoin<Row> & { credit: string } {
  return editions
    .map(({ outlines, credit }) => ({ ...joinByAreaCode(rows, outlines), credit }))
    .reduce((best, other) => (other.matchedCount > best.matchedCount ? other : best));
}
