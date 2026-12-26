export interface MarkerPoint {
  x: number;
  y: number;
}

export interface MarkerArea {
  width: number;
  height: number;
}

export type TitleSide = 'right' | 'left' | 'below' | 'above';

export const NUMBERED_MARKER_RADIUS = 11;
export const MARKER_TITLE_SIZE = 13;
export const MARKER_NUMBER_SIZE = 12;
export const LABEL_HEIGHT = MARKER_TITLE_SIZE + 4;

const TITLE_SIDES: TitleSide[] = ['right', 'left', 'below', 'above'];
const MARKER_GAP = 2;
const TITLE_GAP = 4;
const MAXIMUM_SPREAD_ROUNDS = 300;
// 137.5 degrees apart, so markers at one point leave it in different directions
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function overlaps(first: Box, second: Box): boolean {
  return (
    first.left < second.right &&
    second.left < first.right &&
    first.top < second.bottom &&
    second.top < first.bottom
  );
}

function within(value: number, radius: number, length: number): number {
  return Math.min(length - radius, Math.max(radius, value));
}

export function spreadMarkers(points: MarkerPoint[], radius: number, area: MarkerArea): MarkerPoint[] {
  const spread = points.map((point) => ({ ...point }));
  const distance = radius * 2 + MARKER_GAP;
  for (let round = 0; round < MAXIMUM_SPREAD_ROUNDS; round++) {
    let moved = false;
    for (let first = 0; first < spread.length; first++) {
      for (let second = first + 1; second < spread.length; second++) {
        const one = spread[first];
        const other = spread[second];
        const apart = Math.hypot(other.x - one.x, other.y - one.y);
        // a hundredth of a pixel short is close enough to stop
        if (apart >= distance - 0.01) continue;
        const angle =
          apart === 0 ? second * GOLDEN_ANGLE : Math.atan2(other.y - one.y, other.x - one.x);
        const step = (distance - apart) / 2;
        one.x = within(one.x - Math.cos(angle) * step, radius, area.width);
        one.y = within(one.y - Math.sin(angle) * step, radius, area.height);
        other.x = within(other.x + Math.cos(angle) * step, radius, area.width);
        other.y = within(other.y + Math.sin(angle) * step, radius, area.height);
        moved = true;
      }
    }
    if (!moved) break;
  }
  return spread;
}

export function markersWithRoom(points: MarkerPoint[], radius: number): boolean[] {
  const drawn: MarkerPoint[] = [];
  return points.map((point) => {
    const hasRoom = drawn.every((other) => Math.hypot(other.x - point.x, other.y - point.y) >= radius * 2);
    if (hasRoom) drawn.push(point);
    return hasRoom;
  });
}

export function labelsWithRoom(
  points: MarkerPoint[],
  labels: { width: number; gap: number | null }[],
  area: MarkerArea,
): boolean[] {
  const taken: Box[] = [];
  return points.map((point, index) => {
    const { width, gap } = labels[index];
    const top = point.y + (gap ?? -LABEL_HEIGHT / 2);
    const box = {
      left: point.x - width / 2,
      top,
      right: point.x + width / 2,
      bottom: top + LABEL_HEIGHT,
    };
    const isOnScreen = overlaps(box, { left: 0, top: 0, right: area.width, bottom: area.height });
    if (!isOnScreen || taken.some((other) => overlaps(box, other))) return false;
    taken.push(box);
    return true;
  });
}

export function titlePosition(
  marker: MarkerPoint,
  side: TitleSide,
  title: MarkerArea,
  radius: number,
): MarkerPoint {
  const reach = radius + TITLE_GAP;
  switch (side) {
    case 'right':
      return { x: marker.x + reach, y: marker.y - title.height / 2 };
    case 'left':
      return { x: marker.x - reach - title.width, y: marker.y - title.height / 2 };
    case 'below':
      return { x: marker.x - title.width / 2, y: marker.y + reach };
    case 'above':
      return { x: marker.x - title.width / 2, y: marker.y - reach - title.height };
  }
}

export function titleSides(
  markers: MarkerPoint[],
  titles: MarkerArea[],
  radius: number,
  area: MarkerArea,
): (TitleSide | null)[] {
  const taken: Box[] = markers.map(({ x, y }) => ({
    left: x - radius,
    top: y - radius,
    right: x + radius,
    bottom: y + radius,
  }));
  return markers.map((marker, index) => {
    const title = titles[index];
    for (const side of TITLE_SIDES) {
      const { x, y } = titlePosition(marker, side, title, radius);
      const box = { left: x, top: y, right: x + title.width, bottom: y + title.height };
      const isInside =
        box.left >= 0 && box.top >= 0 && box.right <= area.width && box.bottom <= area.height;
      if (!isInside || taken.some((other) => overlaps(box, other))) continue;
      taken.push(box);
      return side;
    }
    return null;
  });
}
