import { rasterTiles } from '../../hooks/basemapTiles';
import { useAgentLayerStore } from '../../store/agentLayers';
import { useAppStore, type Renderer } from '../../store/app';
import { isDrawnOnCesium, useOgcLayerStore, type OGCLayer } from '../../store/ogcLayers';
import { useTiles3dLayerStore, type Tiles3dLayer } from '../../store/tiles3dLayers';
import { useVectorTileSourceStore, type VectorTileSource } from '../../store/vectorTileSources';
import { getActiveCesiumViewer, getActiveMapLibre } from '../../viewer/registry';

interface CreditedLayer {
  attribution?: string;
  visible?: boolean;
}

export function visibleAttributions(layers: CreditedLayer[]): string[] {
  const shown = layers.flatMap(({ attribution, visible }) =>
    attribution && visible !== false ? attribution.split('\n') : [],
  );
  return [...new Set(shown)];
}

export function creditedServices(
  servicesRenderer: Renderer | null,
  services: OGCLayer[],
  vectorTileSources: VectorTileSource[],
  tiles3dLayers: Tiles3dLayer[],
): CreditedLayer[] {
  if (servicesRenderer === null) return [];
  if (servicesRenderer === 'cesium') return [...services.filter(isDrawnOnCesium), ...tiles3dLayers];
  // WFS features are agent layers, which have the credit and the visibility
  return [...services.filter(({ type }) => type !== 'wfs'), ...vectorTileSources];
}

export function viewerAttributions(): string[] {
  const { activeTab, renderer } = useAppStore.getState();
  return visibleAttributions([
    ...useAgentLayerStore.getState().layers,
    ...creditedServices(
      activeTab === 'globe' ? renderer : null,
      useOgcLayerStore.getState().layers,
      useVectorTileSourceStore.getState().sources,
      useTiles3dLayerStore.getState().layers,
    ),
  ]);
}

export function attributionText(html: string): string {
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  return (body.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function basemapAttributions(): string[] {
  const { activeTab, renderer, basemap, customBasemap } = useAppStore.getState();
  if (activeTab === 'globe' && renderer === 'maplibre') {
    const map = getActiveMapLibre();
    if (!map) return [];
    return Object.keys(map.getStyle().sources)
      .map((id) => attributionText(map.getSource(id)?.attribution ?? ''))
      .filter((text) => text !== '');
  }
  const isGlobe = activeTab === 'globe' && renderer === 'cesium';
  const terrainCredit = isGlobe ? getActiveCesiumViewer()?.terrainProvider.credit?.html : '';
  return [
    rasterTiles(basemap, customBasemap)?.attr ?? '',
    attributionText(terrainCredit ?? ''),
  ].filter((text) => text !== '');
}

export function mapImageAttributions(): string[] {
  return [...new Set([...viewerAttributions(), ...basemapAttributions()])];
}

const FONT_PIXELS = 11;
const LINE_PIXELS = 15;
const PADDING_PIXELS = 6;
const WIDEST_FRACTION = 0.6;

function wrappedLines(context: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.trim().split(/\s+/)) {
    const longer = line ? `${line} ${word}` : word;
    if (line && context.measureText(longer).width > width) {
      lines.push(line);
      line = word;
    } else {
      line = longer;
    }
  }
  return [...lines, line];
}

export interface ImageArea {
  width: number;
  height: number;
  outputPixelsPerCssPixel: number;
}

export function drawAttributions(
  context: CanvasRenderingContext2D,
  attributions: string[],
  { width, height, outputPixelsPerCssPixel: scale }: ImageArea,
): void {
  if (attributions.length === 0) return;
  context.save();
  context.font = `${FONT_PIXELS * scale}px sans-serif`;
  context.textAlign = 'right';
  context.textBaseline = 'middle';
  const padding = PADDING_PIXELS * scale;
  const lineHeight = LINE_PIXELS * scale;
  const widest = width * WIDEST_FRACTION;
  const lines = attributions.flatMap((text) => wrappedLines(context, text, widest));
  const textWidth = Math.min(widest, Math.max(...lines.map((line) => context.measureText(line).width)));
  const boxWidth = textWidth + padding * 2;
  const boxHeight = lines.length * lineHeight + padding;
  context.fillStyle = 'rgba(255,255,255,0.85)';
  context.fillRect(width - boxWidth, height - boxHeight, boxWidth, boxHeight);
  context.fillStyle = '#333';
  lines.forEach((line, index) => {
    const middle = height - boxHeight + padding / 2 + (index + 0.5) * lineHeight;
    // fillText narrows a word wider than its last argument
    context.fillText(line, width - padding, middle, widest);
  });
  context.restore();
}

export function drawMapWithAttributions(
  map: HTMLCanvasElement,
  image: HTMLCanvasElement,
  attributions: string[],
): void {
  const { width, height } = map;
  // canvases reallocate their pixels when a size is set, even to the same value
  if (image.width !== width) image.width = width;
  if (image.height !== height) image.height = height;
  const context = image.getContext('2d');
  if (!context) throw new Error('Export failed, the browser gave no 2D context');
  context.drawImage(map, 0, 0);
  const outputPixelsPerCssPixel = width / (map.clientWidth || width);
  drawAttributions(context, attributions, { width, height, outputPixelsPerCssPixel });
}

export function mapImageWithAttributions(map: HTMLCanvasElement): HTMLCanvasElement {
  const attributions = mapImageAttributions();
  if (attributions.length === 0) return map;
  const image = document.createElement('canvas');
  drawMapWithAttributions(map, image, attributions);
  return image;
}
