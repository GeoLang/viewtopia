export interface AlignmentStation {
  distance: number;
  position: [number, number, number];
  tangent: [number, number, number];
}

export interface NamedStation {
  expressId: number;
  name: string;
  distance: number | null;
  value: number | null;
  valuesDecrease: boolean;
}

export interface AlignmentCurve {
  expressId: number;
  name: string;
  length: number;
  stations: AlignmentStation[];
  namedStations: NamedStation[];
}

export interface UnreadableAlignment {
  expressId: number | null;
  reason: string;
}

export interface ModelAlignments {
  lengthUnitMetres: number;
  alignments: AlignmentCurve[];
  unreadable: UnreadableAlignment[];
}

function finiteTriple(value: unknown): value is [number, number, number] {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((item) => typeof item === 'number' && Number.isFinite(item))
  );
}

function finiteOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function namedStationFrom(item: unknown): NamedStation[] {
  if (!item || typeof item !== 'object') return [];
  const station = item as Record<string, unknown>;
  if (typeof station.expressId !== 'number') return [];
  return [
    {
      expressId: station.expressId,
      name: typeof station.name === 'string' && station.name !== '' ? station.name : `#${station.expressId}`,
      distance: finiteOrNull(station.distance),
      value: finiteOrNull(station.value),
      valuesDecrease: station.valuesDecrease === true,
    },
  ];
}

function alignmentFrom(item: unknown): AlignmentCurve[] {
  if (!item || typeof item !== 'object') return [];
  const curve = item as Record<string, unknown>;
  if (typeof curve.expressId !== 'number' || !Array.isArray(curve.stations) || !Array.isArray(curve.namedStations)) {
    return [];
  }
  const stations = curve.stations.flatMap((station) => {
    if (!station || typeof station !== 'object') return [];
    const point = station as Record<string, unknown>;
    if (typeof point.distance !== 'number' || !Number.isFinite(point.distance)) return [];
    if (!finiteTriple(point.position) || !finiteTriple(point.tangent)) return [];
    return [{ distance: point.distance, position: point.position, tangent: point.tangent }];
  });
  return [
    {
      expressId: curve.expressId,
      name: typeof curve.name === 'string' ? curve.name : '',
      length: finiteOrNull(curve.length) ?? 0,
      stations,
      namedStations: curve.namedStations.flatMap(namedStationFrom),
    },
  ];
}

function unreadableFrom(item: unknown): UnreadableAlignment[] {
  if (!item || typeof item !== 'object') return [];
  const { expressId, reason } = item as Record<string, unknown>;
  if (typeof reason !== 'string') return [];
  return [{ expressId: typeof expressId === 'number' ? expressId : null, reason }];
}

export function alignmentsFrom(body: unknown): ModelAlignments {
  const { alignments, unreadable, lengthUnitMetres } = (body ?? {}) as Record<string, unknown>;
  if (!Array.isArray(alignments) || !Array.isArray(unreadable) || typeof lengthUnitMetres !== 'number') {
    throw new Error('tiletopia returned no lists of alignments.');
  }
  return {
    lengthUnitMetres,
    alignments: alignments.flatMap(alignmentFrom),
    unreadable: unreadable.flatMap(unreadableFrom),
  };
}

function unit(vector: readonly [number, number, number]): [number, number, number] | null {
  const span = Math.hypot(vector[0], vector[1], vector[2]);
  if (span < 1e-9) return null;
  return [vector[0] / span, vector[1] / span, vector[2] / span];
}

function mix(start: number, end: number, t: number): number {
  return start + (end - start) * t;
}

export function stationAt(
  stations: readonly AlignmentStation[],
  distance: number,
): AlignmentStation | null {
  if (stations.length === 0) return null;
  const placed = (station: AlignmentStation, at: number): AlignmentStation => ({
    distance: at,
    position: station.position,
    tangent: unit(station.tangent) ?? station.tangent,
  });
  const first = stations[0];
  if (stations.length === 1 || distance <= first.distance) return placed(first, first.distance);
  const last = stations[stations.length - 1];
  if (distance >= last.distance) return placed(last, last.distance);

  let high = 1;
  while (high < stations.length - 1 && stations[high].distance < distance) high += 1;
  const before = stations[high - 1];
  const after = stations[high];
  const span = after.distance - before.distance;
  const t = span === 0 ? 0 : (distance - before.distance) / span;
  return {
    distance,
    position: [
      mix(before.position[0], after.position[0], t),
      mix(before.position[1], after.position[1], t),
      mix(before.position[2], after.position[2], t),
    ],
    tangent: unit(before.tangent) ?? unit(after.tangent) ?? before.tangent,
  };
}

export function crossSectionPlane(
  station: AlignmentStation,
): { normal: [number, number, number]; offset: number } | null {
  const normal = unit(station.tangent);
  if (!normal) return null;
  const offset =
    normal[0] * station.position[0] + normal[1] * station.position[1] + normal[2] * station.position[2];
  return { normal, offset };
}
