export function bilinear(
  valueAt: (column: number, row: number) => number,
  column: number,
  row: number,
): number {
  const west = Math.floor(column);
  const north = Math.floor(row);
  const east = column - west;
  const south = row - north;
  return (
    (valueAt(west, north) * (1 - east) + valueAt(west + 1, north) * east) * (1 - south) +
    (valueAt(west, north + 1) * (1 - east) + valueAt(west + 1, north + 1) * east) * south
  );
}
