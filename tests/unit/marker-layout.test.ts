import { describe, expect, it } from 'vitest';
import { markersWithRoom, NUMBERED_MARKER_RADIUS, spreadMarkers, titlePosition, titleSides } from '../../src/lib/markerLayout';

const AREA = { width: 400, height: 300 };
const TITLE = { width: 80, height: 15 };

describe('spreadMarkers', () => {
  it('pulls markers at one point far enough apart to read each number', () => {
    const spread = spreadMarkers(Array(6).fill({ x: 200, y: 150 }), NUMBERED_MARKER_RADIUS, AREA);

    for (let first = 0; first < spread.length; first++) {
      for (let second = first + 1; second < spread.length; second++) {
        const apart = Math.hypot(spread[first].x - spread[second].x, spread[first].y - spread[second].y);
        expect(apart).toBeGreaterThan(NUMBERED_MARKER_RADIUS * 2);
      }
    }
  });

  it('leaves a marker with room around it where it is', () => {
    const points = [{ x: 50, y: 50 }, { x: 300, y: 200 }];
    expect(spreadMarkers(points, NUMBERED_MARKER_RADIUS, AREA)).toEqual(points);
  });
});

describe('markersWithRoom', () => {
  it('keeps the number of the better site where two overlap', () => {
    const points = [{ x: 50, y: 50 }, { x: 60, y: 50 }, { x: 75, y: 50 }];
    expect(markersWithRoom(points, NUMBERED_MARKER_RADIUS)).toEqual([true, false, true]);
  });
});

describe('titleSides', () => {
  const boxes = (markers: { x: number; y: number }[]) =>
    titleSides(markers, markers.map(() => TITLE), NUMBERED_MARKER_RADIUS, AREA).flatMap((side, index) => {
      if (!side) return [];
      const { x, y } = titlePosition(markers[index], side, TITLE, NUMBERED_MARKER_RADIUS);
      return [{ left: x, top: y, right: x + TITLE.width, bottom: y + TITLE.height }];
    });

  it('moves a title to the side that is free', () => {
    const markers = [{ x: 390, y: 150 }, { x: 60, y: 150 }, { x: 100, y: 150 }];
    expect(titleSides(markers, markers.map(() => TITLE), NUMBERED_MARKER_RADIUS, AREA)).toEqual([
      'left',
      'below',
      'right',
    ]);
  });

  it('never draws one title over another', () => {
    const drawn = boxes(Array.from({ length: 12 }, (_, index) => ({ x: 180 + (index % 4) * 24, y: 130 + Math.floor(index / 4) * 24 })));

    expect(drawn.length).toBeGreaterThan(0);
    for (const [index, one] of drawn.entries()) {
      for (const other of drawn.slice(index + 1)) {
        const apart =
          one.right <= other.left || other.right <= one.left || one.bottom <= other.top || other.bottom <= one.top;
        expect(apart).toBe(true);
      }
    }
  });
});
