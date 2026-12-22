import { Map as MapLibreMap } from 'maplibre-gl';
import { featuresBounds } from '../../hooks/agentLayerBounds';
import type { PrintBasemap } from '../../hooks/basemapTiles';
import { registerPmtilesProtocol } from '../../features/pmtiles/source';
import { printCanvasSize } from '../../features/printLayout/printMap';
import { registerMapLibreWorker } from '../../lib/maplibreWorkerUrl';
import {
  NUMBERED_MARKER_RADIUS,
  spreadMarkers,
  titlePosition,
  titleSides,
} from '../../lib/markerLayout';
import { metersPerCssPixel, niceScaleBar } from '../../lib/scaleBar';
import type { RankedSite, TradeArea } from '../../features/siteRanking/siteRanking';

export const REPORT_MAP_MM = { width: 186, height: 142 };
export const DISC_COLOR = '#1f3a5f';
export const TRADE_AREA_COLOR = '#2f6fb0';

const MAP_DPI = 220;
const MAP_PADDING_PX = 28;
const MAP_LOAD_TIMEOUT_MS = 60_000;
const JPEG_QUALITY = 0.92;
const TITLE_FONT = '600 12px Helvetica, Arial, sans-serif';
const TITLE_HEIGHT = 15;
const CREDIT_FONT = '9px Helvetica, Arial, sans-serif';
const SCALE_BAR_LENGTH = 90;
const PLACE_NAME_COLOR = '#8b95a5';

function mapIdle(map: MapLibreMap): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('The report map did not load. Check the connection and try again.')),
      MAP_LOAD_TIMEOUT_MS,
    );
    map.once('idle', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

function drawOutlinedText(context: CanvasRenderingContext2D, text: string, x: number, y: number): void {
  context.lineWidth = 3.5;
  context.lineJoin = 'round';
  context.strokeStyle = '#ffffff';
  context.strokeText(text, x, y);
  context.fillStyle = '#1f2937';
  context.fillText(text, x, y);
}

function drawSites(context: CanvasRenderingContext2D, map: MapLibreMap, ranked: RankedSite[], area: { width: number; height: number }): void {
  const places = ranked.map((site) => map.project(site.position));
  const discs = spreadMarkers(places, NUMBERED_MARKER_RADIUS, area);
  context.font = TITLE_FONT;
  const titles = ranked.map((site) => ({
    width: context.measureText(site.name).width,
    height: TITLE_HEIGHT,
  }));
  const sides = titleSides(discs, titles, NUMBERED_MARKER_RADIUS, area);

  discs.forEach((disc, index) => {
    const place = places[index];
    if (Math.hypot(disc.x - place.x, disc.y - place.y) < 1) return;
    context.strokeStyle = DISC_COLOR;
    context.lineWidth = 1.5;
    context.beginPath();
    context.moveTo(place.x, place.y);
    context.lineTo(disc.x, disc.y);
    context.stroke();
    context.fillStyle = DISC_COLOR;
    context.beginPath();
    context.arc(place.x, place.y, 2.5, 0, Math.PI * 2);
    context.fill();
  });

  ranked.forEach((site, index) => {
    const disc = discs[index];
    context.beginPath();
    context.arc(disc.x, disc.y, NUMBERED_MARKER_RADIUS, 0, Math.PI * 2);
    context.fillStyle = DISC_COLOR;
    context.fill();
    context.strokeStyle = '#ffffff';
    context.lineWidth = 1.5;
    context.stroke();
    context.font = TITLE_FONT;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillStyle = '#ffffff';
    context.fillText(String(site.rank), disc.x, disc.y + 0.5);

    const side = sides[index];
    if (!side) return;
    const { x, y } = titlePosition(disc, side, titles[index], NUMBERED_MARKER_RADIUS);
    context.textAlign = 'left';
    context.textBaseline = 'top';
    drawOutlinedText(context, site.name, x, y + 1);
  });
}

function drawScaleAndCredit(context: CanvasRenderingContext2D, map: MapLibreMap, credit: string, area: { width: number; height: number }): void {
  const bar = niceScaleBar(metersPerCssPixel(map.getCenter().lat, map.getZoom() + 1), SCALE_BAR_LENGTH);
  const baseline = area.height - 10;
  context.fillStyle = 'rgba(255,255,255,0.85)';
  context.fillRect(6, baseline - 18, bar.length + 12, 24);
  context.strokeStyle = '#1f2937';
  context.lineWidth = 1.5;
  context.beginPath();
  context.moveTo(12, baseline - 4);
  context.lineTo(12, baseline);
  context.lineTo(12 + bar.length, baseline);
  context.lineTo(12 + bar.length, baseline - 4);
  context.stroke();
  context.font = CREDIT_FONT;
  context.textBaseline = 'bottom';
  context.textAlign = 'left';
  context.fillStyle = '#1f2937';
  context.fillText(bar.label, 12, baseline - 5);

  const creditWidth = context.measureText(credit).width;
  context.fillStyle = 'rgba(255,255,255,0.85)';
  context.fillRect(area.width - creditWidth - 8, area.height - 14, creditWidth + 8, 14);
  context.fillStyle = '#4b5563';
  context.fillText(credit, area.width - creditWidth - 4, area.height - 2);
}

export async function reportMapImage(
  ranked: RankedSite[],
  areas: TradeArea[],
  basemap: PrintBasemap,
): Promise<string> {
  const size = printCanvasSize(REPORT_MAP_MM.width, REPORT_MAP_MM.height, MAP_DPI);
  const area = { width: size.cssWidth, height: size.cssHeight };
  const tradeAreaFeatures = areas.map(
    ({ geometry }): GeoJSON.Feature => ({ type: 'Feature', geometry, properties: {} }),
  );
  const siteFeatures = ranked.map(
    ({ position }): GeoJSON.Feature => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [position.lng, position.lat] },
      properties: {},
    }),
  );
  const bounds = featuresBounds([...tradeAreaFeatures, ...siteFeatures]);
  if (!bounds) throw new Error('There are no sites to draw in the report.');

  const container = document.createElement('div');
  container.style.cssText = `position:fixed;left:-20000px;top:0;width:${area.width}px;height:${area.height}px;pointer-events:none;`;
  document.body.appendChild(container);
  registerMapLibreWorker();
  registerPmtilesProtocol();
  const map = new MapLibreMap({
    container,
    style: basemap.style,
    bounds,
    fitBoundsOptions: { padding: MAP_PADDING_PX, maxZoom: 15 },
    pixelRatio: size.pixelRatio,
    interactive: false,
    attributionControl: false,
    fadeDuration: 0,
    canvasContextAttributes: { preserveDrawingBuffer: true },
  });
  try {
    map.once('style.load', () => {
      for (const layer of map.getStyle().layers) {
        if (layer.type === 'symbol') map.setPaintProperty(layer.id, 'text-color', PLACE_NAME_COLOR);
      }
      map.addSource('trade-areas', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: tradeAreaFeatures },
      });
      map.addLayer({
        id: 'trade-areas-fill',
        type: 'fill',
        source: 'trade-areas',
        paint: { 'fill-color': TRADE_AREA_COLOR, 'fill-opacity': 0.16 },
      });
      map.addLayer({
        id: 'trade-areas-line',
        type: 'line',
        source: 'trade-areas',
        paint: { 'line-color': TRADE_AREA_COLOR, 'line-width': 1.4 },
      });
    });
    await mapIdle(map);

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(area.width * size.pixelRatio);
    canvas.height = Math.round(area.height * size.pixelRatio);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The browser gave no 2D canvas for the report map.');
    context.drawImage(map.getCanvas(), 0, 0, canvas.width, canvas.height);
    context.scale(size.pixelRatio, size.pixelRatio);
    drawSites(context, map, ranked, area);
    drawScaleAndCredit(context, map, basemap.credit, area);
    return canvas.toDataURL('image/jpeg', JPEG_QUALITY);
  } finally {
    map.remove();
    container.remove();
  }
}
