import { describe, expect, it } from 'vitest';
import type { NamedStation } from '../../src/features/scene/alignmentSection';
import {
  distanceOfStationValue,
  formatStation,
  lastNamedStation,
  parseStation,
  stationValueAt,
} from '../../src/features/scene/stationNumbers';

const FOOT = 0.3048;

function named(distance: number | null, value: number | null, valuesDecrease = false, name = 'x'): NamedStation {
  return { expressId: 1, name, distance, value, valuesDecrease };
}

describe('station values', () => {
  it('count on from the last numbered station, and back before the first', () => {
    const stations = [named(100, 12400), named(50, null), named(null, 5)];
    expect(stationValueAt(stations, 1000, 350)).toBe(12650);
    expect(stationValueAt(stations, 1000, 0)).toBe(12300);
    expect(distanceOfStationValue(stations, 1000, 12650)).toBe(350);
    expect(distanceOfStationValue(stations, 1000, 12299)).toBeNull();
    expect(distanceOfStationValue(stations, 1000, 13301)).toBeNull();
  });

  it('jump at a station equation and skip the numbers it leaves out', () => {
    const stations = [named(0, 0), named(500, 2000)];
    expect(stationValueAt(stations, 1000, 499)).toBe(499);
    expect(stationValueAt(stations, 1000, 600)).toBe(2100);
    expect(distanceOfStationValue(stations, 1000, 2100)).toBe(600);
    expect(distanceOfStationValue(stations, 1000, 1000)).toBeNull();
  });

  it('fall along a road numbered against its direction', () => {
    const stations = [named(0, 3000, true)];
    expect(stationValueAt(stations, 1000, 250)).toBe(2750);
    expect(distanceOfStationValue(stations, 1000, 2750)).toBe(250);
  });

  it('are absent without a numbered station', () => {
    expect(stationValueAt([named(0, null)], 1000, 10)).toBeNull();
    expect(distanceOfStationValue([named(0, null)], 1000, 10)).toBeNull();
  });
});

describe('station text', () => {
  it('has kilometres and metres, or hundreds of feet', () => {
    expect(formatStation(12400, 1)).toBe('12+400.0');
    expect(formatStation(12005.25, 0.001)).toBe('12+005.3');
    expect(formatStation(999.96, 1)).toBe('1+000.0');
    expect(formatStation(-20, 1)).toBe('-0+020.0');
    expect(formatStation(2367.5 * FOOT, FOOT)).toBe('23+67.5');
    expect(formatStation(2305 * FOOT, FOOT)).toBe('23+05.0');
  });

  it('is read back, with the number of digits after the plus as the step', () => {
    expect(parseStation('km 12+400', 1)).toBe(12400);
    expect(parseStation('12+400,5', 1)).toBe(12400.5);
    expect(parseStation('124+00', 1)).toBe(12400);
    expect(parseStation('STA 23+67.5', FOOT)).toBeCloseTo(2367.5 * FOOT, 9);
    expect(parseStation('-0+020', 1)).toBe(-20);
    expect(parseStation('bridge', 1)).toBeNull();
    expect(parseStation('12400', 1)).toBeNull();
  });
});

describe('lastNamedStation', () => {
  it('is the closest one behind', () => {
    const stations = [named(700, null, false, 'Bridge'), named(0, null, false, 'Start'), named(null, null, false, 'Lost')];
    expect(lastNamedStation(stations, 745.5)).toEqual({ name: 'Bridge', beyond: 45.5 });
    expect(lastNamedStation(stations, 10)).toEqual({ name: 'Start', beyond: 10 });
    expect(lastNamedStation([stations[0]], 10)).toBeNull();
  });
});
