import type { SharedCamera } from '../../hooks/sharedCamera';
import { niceScaleBar } from '../../lib/scaleBar';
import type { LayerLegendEntry } from '../symbology/layerLegend';

/**
 * A printed page laid out in millimetres, with the origin at the top left,
 * which is the coordinate space jsPDF draws in.
 */

export type PageSizeName = 'a4' | 'a3' | 'letter' | 'legal';
export type PageOrientation = 'portrait' | 'landscape';

/** Portrait millimetres, the form jsPDF's format array expects. */
export const PAGE_SIZES_MM: Record<PageSizeName, [number, number]> = {
  a4: [210, 297],
  a3: [297, 420],
  letter: [215.9, 279.4],
  legal: [215.9, 355.6],
};

const MIN_CONTENT_MM = 20;
const MIN_MAP_WIDTH_MM = 60;
const TITLE_BAND_MM = 12;
const TITLE_FONT_PT = 16;
const LEGEND_WIDTH_MM = 45;
const LEGEND_GAP_MM = 4;
const LEGEND_PAD_MM = 3;
const LEGEND_GROUP_MM = 6;
const LEGEND_ROW_MM = 5;
const LEGEND_SWATCH_MM = 3.5;
const LEGEND_FONT_PT = 8;
const CSS_PIXEL_MM = 25.4 / 96;
const INSET_MM = 5;
const SCALE_BAR_TARGET_MM = 40;
const SCALE_BAR_HEIGHT_MM = 8;
const SCALE_BAR_FONT_PT = 8;
const NORTH_ARROW_MM = 14;

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PageSetup {
  size: PageSizeName;
  orientation: PageOrientation;
  marginMm: number;
}

/** One layer's swatches, the shape the legend panel shows on screen. */
export interface LegendGroup {
  name: string;
  entries: LayerLegendEntry[];
}

export type LegendLine =
  | { kind: 'group'; text: string; y: number }
  | {
      kind: 'swatch';
      text: string;
      y: number;
      height: number;
      // the sizes of the symbol are millimetres
      symbol: Omit<LayerLegendEntry, 'label'>;
    };

export type PageElement =
  | { kind: 'title'; rect: Rect; text: string; fontSize: number }
  | { kind: 'map'; rect: Rect }
  | { kind: 'legend'; rect: Rect; lines: LegendLine[]; swatchSize: number; symbolWidth: number; fontSize: number }
  | { kind: 'scaleBar'; rect: Rect; label: string; fontSize: number }
  | { kind: 'northArrow'; rect: Rect; bearing: number };

export interface PageContent {
  title: string;
  legend: LegendGroup[];
  camera: SharedCamera | null;
  /** null leaves the scale bar off */
  metersPerCssPixel: number | null;
  northArrow: boolean;
  /** the captured map image in CSS pixels, which sets both its aspect and the page scale */
  mapSize: { width: number; height: number } | null;
}

export function pageSizeMm(setup: PageSetup): [number, number] {
  const [width, height] = PAGE_SIZES_MM[setup.size];
  return setup.orientation === 'landscape' ? [height, width] : [width, height];
}

/** The largest rect of this aspect that fits inside the frame, centred. */
export function fitRect(frame: Rect, aspect: number): Rect {
  if (!(aspect > 0)) return frame;
  const width = Math.min(frame.width, frame.height * aspect);
  const height = width / aspect;
  return {
    x: frame.x + (frame.width - width) / 2,
    y: frame.y + (frame.height - height) / 2,
    width,
    height,
  };
}

function clampMargin(marginMm: number, pageWidth: number, pageHeight: number): number {
  const largest = (Math.min(pageWidth, pageHeight) - MIN_CONTENT_MM) / 2;
  return Math.max(0, Math.min(marginMm, largest));
}

function printedSymbol(entry: LayerLegendEntry, mmPerPixel: number): Omit<LayerLegendEntry, 'label'> {
  const { color, radius, lineWidth, outline } = entry;
  return {
    color,
    ...(radius === undefined ? {} : { radius: radius * mmPerPixel }),
    ...(lineWidth === undefined ? {} : { lineWidth: lineWidth * mmPerPixel }),
    ...(outline ? { outline: { ...outline, width: outline.width * mmPerPixel } } : {}),
  };
}

function legendLines(
  groups: LegendGroup[],
  { y: top, height: maxHeight }: Rect,
  mmPerPixel: number,
): { lines: LegendLine[]; height: number; symbolWidth: number } {
  const lines: LegendLine[] = [];
  const limit = top + maxHeight - LEGEND_PAD_MM;
  let y = top + LEGEND_PAD_MM;
  let symbolWidth = LEGEND_SWATCH_MM;

  for (const group of groups) {
    if (y + LEGEND_GROUP_MM > limit) break;
    lines.push({ kind: 'group', text: group.name, y });
    y += LEGEND_GROUP_MM;
    for (const entry of group.entries) {
      const symbol = printedSymbol(entry, mmPerPixel);
      const height = Math.max(LEGEND_SWATCH_MM, 2 * (symbol.radius ?? 0), symbol.lineWidth ?? 0);
      const rowHeight = height + LEGEND_ROW_MM - LEGEND_SWATCH_MM;
      if (y + rowHeight > limit) break;
      lines.push({ kind: 'swatch', text: entry.label, y, height, symbol });
      y += rowHeight;
      symbolWidth = Math.max(symbolWidth, 2 * (symbol.radius ?? 0));
    }
  }

  return { lines, height: y - top + LEGEND_PAD_MM, symbolWidth };
}

/** What the page gives the title, the map and the legend, before any of them is drawn. */
interface PageBands {
  titleBand: Rect | null;
  mapFrame: Rect;
  legendBand: Rect | null;
}

function pageBands(
  setup: PageSetup,
  content: Pick<PageContent, 'title' | 'legend'>,
): PageBands {
  const [pageWidth, pageHeight] = pageSizeMm(setup);
  const margin = clampMargin(setup.marginMm, pageWidth, pageHeight);
  const left = margin;
  const width = pageWidth - margin * 2;
  const bottom = pageHeight - margin;

  const titleBand = content.title.trim()
    ? { x: left, y: margin, width, height: TITLE_BAND_MM }
    : null;
  const top = titleBand ? margin + TITLE_BAND_MM : margin;
  const height = bottom - top;

  const hasLegend =
    content.legend.some((group) => group.entries.length > 0) &&
    width - LEGEND_WIDTH_MM - LEGEND_GAP_MM >= MIN_MAP_WIDTH_MM;

  return {
    titleBand,
    mapFrame: {
      x: left,
      y: top,
      width: hasLegend ? width - LEGEND_WIDTH_MM - LEGEND_GAP_MM : width,
      height,
    },
    legendBand: hasLegend
      ? { x: left + width - LEGEND_WIDTH_MM, y: top, width: LEGEND_WIDTH_MM, height }
      : null,
  };
}

/**
 * The millimetres the map has to work with, which is what a renderer drawing
 * for the page rather than for the screen has to fill.
 */
export function mapFrameMm(
  setup: PageSetup,
  content: Pick<PageContent, 'title' | 'legend'>,
): Rect {
  return pageBands(setup, content).mapFrame;
}

/**
 * Everything the page draws, in the order it draws: the map image first, then
 * whatever sits over it. The map keeps the captured image's aspect, so a page
 * shaped unlike the viewer letterboxes rather than stretching the world.
 */
export function composePage(setup: PageSetup, content: PageContent): PageElement[] {
  const { titleBand, mapFrame, legendBand } = pageBands(setup, content);
  const elements: PageElement[] = [];

  if (titleBand) {
    elements.push({
      kind: 'title',
      rect: titleBand,
      text: content.title.trim(),
      fontSize: TITLE_FONT_PT,
    });
  }

  const aspect = content.mapSize ? content.mapSize.width / content.mapSize.height : 0;
  const map = fitRect(mapFrame, aspect);
  elements.push({ kind: 'map', rect: map });

  if (legendBand) {
    const mmPerPixel = content.mapSize ? map.width / content.mapSize.width : CSS_PIXEL_MM;
    const { lines, height, symbolWidth } = legendLines(content.legend, legendBand, mmPerPixel);
    elements.push({
      kind: 'legend',
      rect: { ...legendBand, height: Math.min(height, legendBand.height) },
      lines,
      swatchSize: LEGEND_SWATCH_MM,
      symbolWidth,
      fontSize: LEGEND_FONT_PT,
    });
  }

  if (content.metersPerCssPixel !== null && content.mapSize) {
    const groundMeters = content.metersPerCssPixel * content.mapSize.width;
    const bar = niceScaleBar(groundMeters / map.width, SCALE_BAR_TARGET_MM);
    if (bar.length > 0) {
      elements.push({
        kind: 'scaleBar',
        rect: {
          x: map.x + INSET_MM,
          y: map.y + map.height - INSET_MM - SCALE_BAR_HEIGHT_MM,
          width: bar.length,
          height: SCALE_BAR_HEIGHT_MM,
        },
        label: bar.label,
        fontSize: SCALE_BAR_FONT_PT,
      });
    }
  }

  if (content.northArrow && content.camera) {
    elements.push({
      kind: 'northArrow',
      rect: {
        x: map.x + map.width - INSET_MM - NORTH_ARROW_MM,
        y: map.y + INSET_MM,
        width: NORTH_ARROW_MM,
        height: NORTH_ARROW_MM,
      },
      bearing: content.camera.bearing,
    });
  }

  return elements;
}
