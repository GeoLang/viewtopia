import type { Outline } from './areas';

interface AreaJoin<Row> {
  // an area with several outlines has one entry for each
  drawn: { row: Row; geometry: GeoJSON.Geometry }[];
  matchedCount: number;
  unmatched: Row[];
}

export function joinByAreaCode<Row extends { areaCode: string }>(rows: Row[], outlines: Outline[]): AreaJoin<Row> {
  const rowOf = new Map(rows.map((row) => [row.areaCode, row]));
  const drawn = outlines.flatMap(({ code, geometry }) => {
    const row = rowOf.get(code);
    return row ? [{ row, geometry }] : [];
  });
  const matched = new Set(drawn.map(({ row }) => row.areaCode));
  return { drawn, matchedCount: matched.size, unmatched: [...rowOf.values()].filter(({ areaCode }) => !matched.has(areaCode)) };
}
