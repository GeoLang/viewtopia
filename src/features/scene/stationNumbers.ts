import type { NamedStation } from './alignmentSection';

interface NumberedStretch {
  from: number;
  to: number;
  distance: number;
  value: number;
  direction: 1 | -1;
}

function numberedStretches(stations: readonly NamedStation[], length: number): NumberedStretch[] {
  const numbered = stations
    .flatMap(({ distance, value, valuesDecrease }) =>
      distance === null || value === null ? [] : [{ distance, value, direction: valuesDecrease ? (-1 as const) : (1 as const) }],
    )
    .sort((one, other) => one.distance - other.distance);
  return numbered.map((station, index) => ({
    ...station,
    from: index === 0 ? 0 : station.distance,
    to: numbered[index + 1]?.distance ?? length,
  }));
}

export function stationValueAt(stations: readonly NamedStation[], length: number, distance: number): number | null {
  const stretch = numberedStretches(stations, length).filter(({ from }) => from <= distance).at(-1);
  if (!stretch) return null;
  return stretch.value + stretch.direction * (distance - stretch.distance);
}

const MATCH_METRES = 0.001;

export function distanceOfStationValue(
  stations: readonly NamedStation[],
  length: number,
  value: number,
): number | null {
  for (const stretch of numberedStretches(stations, length)) {
    const distance = stretch.distance + stretch.direction * (value - stretch.value);
    if (distance >= stretch.from - MATCH_METRES && distance <= stretch.to + MATCH_METRES) {
      return Math.min(Math.max(distance, stretch.from), stretch.to);
    }
  }
  return null;
}

// the international and the US survey foot differ by 0.0000006 m
function isFoot(unitMetres: number): boolean {
  return Math.abs(unitMetres - 0.3048) < 1e-5;
}

export function formatStation(valueMetres: number, lengthUnitMetres: number): string {
  const foot = isFoot(lengthUnitMetres);
  const perStation = foot ? 100 : 1000;
  const tenths = Math.round(Math.abs(foot ? valueMetres / lengthUnitMetres : valueMetres) * 10);
  const whole = Math.floor(tenths / (perStation * 10));
  const rest = (tenths / 10 - whole * perStation).toFixed(1);
  return `${valueMetres < 0 && tenths > 0 ? '-' : ''}${whole}+${rest.padStart(foot ? 4 : 5, '0')}`;
}

export function parseStation(text: string, lengthUnitMetres: number): number | null {
  const match = /^\s*(?:km|sta\.?)?\s*(-?)(\d+)\+(\d{2,3})(?:[.,](\d+))?\s*$/i.exec(text);
  if (!match) return null;
  const [, sign, whole, rest, decimals = ''] = match;
  const value = Number(whole) * 10 ** rest.length + Number(`${rest}.${decimals}`);
  return (sign === '-' ? -value : value) * (isFoot(lengthUnitMetres) ? lengthUnitMetres : 1);
}

export function lastNamedStation(
  stations: readonly NamedStation[],
  distance: number,
): { name: string; beyond: number } | null {
  let last: { name: string; beyond: number } | null = null;
  for (const station of stations) {
    if (station.distance === null || station.distance > distance + MATCH_METRES) continue;
    const beyond = Math.max(distance - station.distance, 0);
    if (!last || beyond <= last.beyond) last = { name: station.name, beyond };
  }
  return last;
}
