import { HEIGHT_COLORS, type ColorMode, classColor } from './scanColors';
import type { ScanSlice, ScanSummary } from './worker';

export interface SliceView {
  alongAtLeft: number;
  heightAtTop: number;
  pixelsPerMetre: number;
  heightStretch: number;
}

export interface PlotSize {
  width: number;
  height: number;
}

export interface SlicePlace {
  along: number;
  height: number;
}

type Rgb = [number, number, number];

const POINT_PIXELS = 2;
const FIT_MARGIN = 0.06;

const rgbOf = (color: string): Rgb => {
  const value = Number.parseInt(color.slice(1), 16);
  return [value >> 16, (value >> 8) & 0xff, value & 0xff];
};
const HEIGHT_RGB = HEIGHT_COLORS.map(rgbOf);

const fraction = (value: number, [low, high]: [number, number]) =>
  Math.min(1, Math.max(0, (value - low) / Math.max(high - low, Number.EPSILON)));

function heightColor(fractionUp: number): Rgb {
  const step = fractionUp * (HEIGHT_RGB.length - 1);
  const below = Math.min(Math.floor(step), HEIGHT_RGB.length - 2);
  const mixed = HEIGHT_RGB[below].map((value, channel) => {
    const above = HEIGHT_RGB[below + 1][channel];
    return value + (above - value) * (step - below);
  });
  return mixed as Rgb;
}

export function pointColors(
  mode: ColorMode,
  slice: ScanSlice,
  summary: ScanSummary,
  commonMetres: [number, number],
): (index: number) => Rgb {
  if (mode === 'height') return (index) => heightColor(fraction(slice.places[2 * index + 1], commonMetres));
  if (mode === 'class') {
    const colors = Array.from({ length: 256 }, (_, code) => rgbOf(classColor(code)));
    return (index) => colors[slice.classifications[index]];
  }
  if (mode === 'intensity') {
    return (index) => {
      const grey = 16 + 239 * fraction(slice.intensities[index], summary.commonIntensities);
      return [grey, grey, grey];
    };
  }
  return (index) => [slice.colors[3 * index], slice.colors[3 * index + 1], slice.colors[3 * index + 2]];
}

export function viewOfWholeSlice(
  { places }: ScanSlice,
  length: number,
  { width, height }: PlotSize,
  heightStretch: number,
): SliceView {
  let low = Number.POSITIVE_INFINITY;
  let high = Number.NEGATIVE_INFINITY;
  for (let index = 1; index < places.length; index += 2) {
    low = Math.min(low, places[index]);
    high = Math.max(high, places[index]);
  }
  if (low > high) [low, high] = [0, 1];
  const tall = Math.max(high - low, 0.1) * heightStretch;
  const pixelsPerMetre = Math.min(width / length, height / tall) * (1 - 2 * FIT_MARGIN);
  return {
    alongAtLeft: length / 2 - width / pixelsPerMetre / 2,
    heightAtTop: (low + high) / 2 + height / (pixelsPerMetre * heightStretch) / 2,
    pixelsPerMetre,
    heightStretch,
  };
}

export function onScreen({ along, height }: SlicePlace, view: SliceView): [number, number] {
  return [
    (along - view.alongAtLeft) * view.pixelsPerMetre,
    (view.heightAtTop - height) * view.pixelsPerMetre * view.heightStretch,
  ];
}

export function zoomedAt(view: SliceView, [x, y]: [number, number], factor: number): SliceView {
  const kept = 1 - 1 / factor;
  return {
    ...view,
    alongAtLeft: view.alongAtLeft + (x / view.pixelsPerMetre) * kept,
    heightAtTop: view.heightAtTop - (y / (view.pixelsPerMetre * view.heightStretch)) * kept,
    pixelsPerMetre: view.pixelsPerMetre * factor,
  };
}

export function movedBy(view: SliceView, x: number, y: number): SliceView {
  return {
    ...view,
    alongAtLeft: view.alongAtLeft - x / view.pixelsPerMetre,
    heightAtTop: view.heightAtTop + y / (view.pixelsPerMetre * view.heightStretch),
  };
}

export function plotPoints(
  image: ImageData,
  { places }: ScanSlice,
  view: SliceView,
  colorOf: (index: number) => Rgb,
): void {
  const { width, height, data } = image;
  for (let index = 0; index < places.length / 2; index++) {
    const [x, y] = onScreen({ along: places[2 * index], height: places[2 * index + 1] }, view).map(Math.round);
    if (x < 0 || y < 0 || x > width - POINT_PIXELS || y > height - POINT_PIXELS) continue;
    const [red, green, blue] = colorOf(index);
    for (let down = 0; down < POINT_PIXELS; down++) {
      for (let right = 0; right < POINT_PIXELS; right++) {
        const at = 4 * ((y + down) * width + x + right);
        data[at] = red;
        data[at + 1] = green;
        data[at + 2] = blue;
        data[at + 3] = 255;
      }
    }
  }
}

export function pointNear(
  { places }: ScanSlice,
  view: SliceView,
  [x, y]: [number, number],
  reachPixels: number,
): number | null {
  let nearest: number | null = null;
  let least = reachPixels;
  for (let index = 0; index < places.length / 2; index++) {
    const [pointX, pointY] = onScreen({ along: places[2 * index], height: places[2 * index + 1] }, view);
    const distance = Math.hypot(pointX - x, pointY - y);
    if (distance <= least) {
      least = distance;
      nearest = index;
    }
  }
  return nearest;
}

export function roundTicks(from: number, to: number, mostTicks: number): number[] {
  const rough = (to - from) / mostTicks;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((multiple) => multiple * power).find((candidate) => candidate >= rough) ?? rough;
  const ticks: number[] = [];
  for (let tick = Math.ceil(from / step); tick * step <= to; tick++) ticks.push(Number((tick * step).toPrecision(12)));
  return ticks;
}
