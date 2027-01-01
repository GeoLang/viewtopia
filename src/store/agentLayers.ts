import { create } from 'zustand';
import { agentLayersBounds, type LayerBounds } from '../hooks/agentLayerBounds';
import { completeFeatures, type FeatureCondition } from '../features/featureDisplay/featureFilter';
import {
  applySymbology,
  clearSymbology,
  POINT_RADIUS,
  type SymbolSize,
  type Symbology,
  withDrawnFeatures,
} from '../features/symbology/symbology';
import { asColor } from '../lib/color';
import { isViewHeld } from '../lib/heldView';
import type { LineHeights } from '../features/lineHeights/lineHeights';
import type { Corners } from '../overlay/georeference';
import { randomUuid } from '../lib/randomUuid';
import { NO_FEATURES, type LiveFeed } from '../features/liveFeeds/liveFeed';
import type { FileSource } from '../features/twinPage/content';

/** Fallback for a layer or marker colour the browser cannot read. */
export const DEFAULT_LAYER_COLOR = '#38bdf8';

/**
 * Layers the agent asked us to draw (from a ui_spec). Held here rather than
 * pushed straight into one renderer, so every renderer can draw the same set
 * and switching between them keeps the results on screen.
 */
/** Per-layer drawing overrides, from a plugin's LayerOptions. */
export interface AgentLayerStyle extends SymbolSize {
  /** fill opacity, 0..1 */
  opacity?: number;
  filled?: boolean;
  stroked?: boolean;
  markerNumberField?: string;
  markerTitleField?: string;
  /** Unset draws the lines at the heights of the file, or at zero. */
  lineHeights?: LineHeights;
}

type AgentLayerPaint = Required<
  Pick<AgentLayerStyle, 'opacity' | 'radius' | 'lineWidth' | 'filled' | 'stroked'>
>;

/**
 * Zoom levels a layer draws over: min inclusive, max exclusive, the way
 * MapLibre reads minzoom/maxzoom. 0 to 24 is the whole span, which is what a
 * layer with no range set draws over.
 */
export interface ZoomRange {
  min: number;
  max: number;
}

export const ZOOM_LIMITS: ZoomRange = { min: 0, max: 24 };

export interface FeatureDisplay {
  /** A feature matches every condition, or no map or tool gets it. */
  filter?: FeatureCondition[];
  /** The column written beside each feature. */
  labelField?: string;
  /** The columns a click shows, in this order. Unset shows them all. */
  clickFields?: string[];
}

export interface AgentLayer extends FeatureDisplay {
  id: string;
  name: string;
  /** Unset means nobody chose a colour, and the renderers fall back. */
  color?: string;
  geojson: GeoJSON.FeatureCollection;
  style?: AgentLayerStyle;
  /**
   * Relative path of the file this layer was read from, e.g.
   * "outputs/venice_env_risk.gpkg". Unset for a layer with no file behind it
   * (a drawing, a SQL result, a plugin's own geometry).
   */
  path?: string;
  attribution?: string;
  /** The ptolemy datasets the features were copied from. */
  datasetIds?: string[];
  /** Set while the layer is styled by its data: the classes, for the legend. */
  symbology?: Symbology;
  /** Every feature, unstyled. Set while a filter or a symbology changes what `geojson` has. */
  sourceGeojson?: GeoJSON.FeatureCollection;
  /** The address the features are read from again and again. The features are not saved. */
  liveFeed?: LiveFeed;
  /** Unset counts as visible. */
  visible?: boolean;
  /** Set for personal data: left out of saved projects, live maps and what the chat model reads. */
  staysInBrowser?: boolean;
  /** Unset means the layer draws at every zoom. */
  zoomRange?: ZoomRange;
  /** The features file of the tool run in tiletopia that made the layer, with its tile key. */
  resultUrl?: string;
  arcgisLayerUrl?: string;
  catalogueFile?: FileSource;
}

export function withoutFeedFeatures(layer: AgentLayer): AgentLayer {
  return layer.liveFeed ? { ...layer, geojson: NO_FEATURES } : layer;
}

/** What the renderers draw: everything the layer switch has not turned off. */
export function visibleLayers(layers: AgentLayer[]): AgentLayer[] {
  return layers.filter((layer) => layer.visible !== false);
}

/** Whether a layer's scale range lets it draw at this zoom. */
export function drawnAtZoom(layer: AgentLayer, zoom: number): boolean {
  const range = layer.zoomRange;
  if (!range) return true;
  return zoom >= range.min && zoom < range.max;
}

/**
 * A range every renderer can take: whole zoom levels inside the limits, with
 * room for at least one level, since MapLibre rejects a maxzoom at or under its
 * minzoom. The whole span is no restriction at all, so it comes back as null.
 */
export function normalizeZoomRange(range: ZoomRange | null | undefined): ZoomRange | null {
  if (!range || !Number.isFinite(range.min) || !Number.isFinite(range.max)) return null;
  const min = Math.min(Math.max(Math.round(range.min), ZOOM_LIMITS.min), ZOOM_LIMITS.max - 1);
  const max = Math.min(Math.max(Math.round(range.max), min + 1), ZOOM_LIMITS.max);
  if (min === ZOOM_LIMITS.min && max === ZOOM_LIMITS.max) return null;
  return { min, max };
}

function withZoomRange(layer: AgentLayer, range: ZoomRange | null | undefined): AgentLayer {
  const normalized = normalizeZoomRange(range);
  if (!normalized) {
    const { zoomRange: _cleared, ...rest } = layer;
    return rest;
  }
  return { ...layer, zoomRange: normalized };
}

function withFeatureDisplay(layer: AgentLayer, changes: FeatureDisplay): AgentLayer {
  const { filter, labelField, clickFields, ...rest } = layer;
  const next: FeatureDisplay = { filter, labelField, clickFields, ...changes };
  return withDrawnFeatures({
    ...rest,
    ...(next.filter?.length ? { filter: next.filter } : {}),
    ...(next.labelField ? { labelField: next.labelField } : {}),
    ...(next.clickFields?.length ? { clickFields: next.clickFields } : {}),
  });
}

/** The colour to draw a layer in, whether or not anyone chose one. */
export function layerColor(layer: AgentLayer): string {
  return layer.color ?? DEFAULT_LAYER_COLOR;
}

/** Fills in what a layer left unset, so the three renderers draw it the same. */
export function layerStyle(layer: AgentLayer): AgentLayerPaint {
  return {
    opacity: layer.style?.opacity ?? 0.3,
    radius: layer.style?.radius ?? POINT_RADIUS,
    lineWidth: layer.style?.lineWidth ?? 2,
    filled: layer.style?.filled ?? true,
    stroked: layer.style?.stroked ?? true,
  };
}

/**
 * An image draped over the map: an uploaded plan or PDF page, or a raster
 * analysis result. Kept apart from the vector layers because it shares none of
 * their machinery (symbology, PMTiles export, feature bounds) and because its
 * data URL runs to megabytes, which a saved project file has no business
 * carrying: the bitmap goes to IndexedDB instead, see overlay/overlayImages.
 */
export interface AgentRasterLayer {
  id: string;
  name: string;
  /** data URL of the image */
  url: string;
  /** the ptolemy project attachment holding the bitmap, once it has been uploaded */
  attachmentId?: string;
  corners: Corners;
  opacity: number;
  visible: boolean;
}

export type ImageOverlayEntry = Omit<AgentRasterLayer, 'url'>;

/** A point the agent dropped via add_marker. Accumulates until clear_entities. */
export interface AgentMarker {
  id: string;
  lon: number;
  lat: number;
  color: string;
  label?: string;
}

interface AgentLayerState {
  layers: AgentLayer[];
  rasterLayers: AgentRasterLayer[];
  missingOverlays: ImageOverlayEntry[];
  editingRasterId: string | null;
  markers: AgentMarker[];
  /** Bumped each time a new spec lands, so renderers know to reframe. */
  generation: number;
  frame: LayerBounds | null;
  setLayers: (layers: AgentLayer[]) => void;
  /** Add one layer (add_geojson / sql_query / plugin); a known id replaces that layer, fit reframes the view. */
  addLayer: (layer: AgentLayer, fit?: boolean) => void;
  addLayers: (layers: AgentLayer[]) => void;
  /** Drop one layer by id (a panel taking back what it added). */
  removeLayer: (id: string) => void;
  /** Fill opacity of one layer, which every renderer reads through layerStyle. */
  setLayerOpacity: (id: string, opacity: number) => void;
  /** Single colour of one layer, which any symbology class overrides per feature. */
  setLayerColor: (id: string, color: string) => void;
  setLayerSize: (id: string, size: SymbolSize) => void;
  setLineHeights: (id: string, lineHeights: LineHeights | undefined) => void;
  setLayerFeatures: (id: string, geojson: GeoJSON.FeatureCollection) => void;
  /** Style one layer by its data, or null to go back to one colour. */
  setSymbology: (id: string, symbology: Symbology | null) => void;
  /** Limit one layer to a zoom range, or null to draw it at every zoom. */
  setZoomRange: (id: string, range: ZoomRange | null) => void;
  setFeatureDisplay: (id: string, changes: FeatureDisplay) => void;
  setResultUrl: (id: string, resultUrl: string | undefined) => void;
  /** Drape an image over the map; a known id replaces that layer. */
  addRasterLayer: (layer: AgentRasterLayer) => void;
  removeRasterLayer: (id: string) => void;
  setRasterOpacity: (id: string, opacity: number) => void;
  /** Move one image's corners, which is what dragging a corner handle does. */
  setRasterCorners: (id: string, corners: Corners) => void;
  /** Show or hide one layer, vector or image, in whichever list holds the id. */
  setLayerVisible: (id: string, visible: boolean) => void;
  /** The image whose corner handles are on the map, or null for none. */
  setEditingRaster: (id: string | null) => void;
  addMarker: (marker: Omit<AgentMarker, 'id'>) => void;
  /** Put back a saved set, ids and all, where addMarker would mint new ones. */
  setMarkers: (markers: AgentMarker[]) => void;
  clearMarkers: () => void;
  clear: () => void;
}

/** Normalize any GeoJSON root (FeatureCollection | Feature | geometry) to a FeatureCollection. */
export function toFeatureCollection(data: unknown): GeoJSON.FeatureCollection | null {
  const g = data as { type?: string } | null;
  if (!g?.type) return null;
  if (g.type === 'FeatureCollection') return g as GeoJSON.FeatureCollection;
  if (g.type === 'Feature')
    return { type: 'FeatureCollection', features: [g as GeoJSON.Feature] };
  return {
    type: 'FeatureCollection',
    features: [{ type: 'Feature', geometry: g as GeoJSON.Geometry, properties: {} }],
  };
}

function coordsInRange(c: unknown): boolean {
  if (!Array.isArray(c)) return false;
  if (typeof c[0] === 'number') {
    return typeof c[1] === 'number' && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90;
  }
  return c.every(coordsInRange);
}

function geometryInRange(g: GeoJSON.Geometry | null | undefined): boolean {
  if (!g) return false;
  if (g.type === 'GeometryCollection') return g.geometries.every(geometryInRange);
  return coordsInRange((g as { coordinates?: unknown }).coordinates);
}

export function inRangeFeatures(geojson: GeoJSON.FeatureCollection): GeoJSON.FeatureCollection {
  return { ...geojson, features: geojson.features.filter((f) => geometryInRange(f.geometry)) };
}

// geolang writes these columns, one line per source dataset
const ATTRIBUTION_COLUMN = 'ptolemy_attribution';
const DATASET_COLUMN = 'ptolemy_dataset_id';

function linesInColumn(geojson: GeoJSON.FeatureCollection, column: string): string[] {
  const lines = geojson.features.flatMap(({ properties }) => {
    const value: unknown = properties?.[column];
    return typeof value === 'string' ? value.split('\n').filter((line) => line.trim()) : [];
  });
  return [...new Set(lines)];
}

// a degrees-vs-metres tool mistake yields coordinates far outside lon/lat
// range, which throws inside maplibre's LngLat and takes down the viewer,
// so drop bad features before any renderer sees them
function sanitizeLayers(layers: AgentLayer[]): AgentLayer[] {
  const out: AgentLayer[] = [];
  for (const layer of layers) {
    const given = completeFeatures(layer);
    const complete = inRangeFeatures(given);
    if (complete.features.length === 0 && !layer.liveFeed) {
      console.warn(`agent layer "${layer.name}" dropped: coordinates outside lon/lat range`);
      continue;
    }
    if (complete.features.length < given.features.length) {
      console.warn(`agent layer "${layer.name}": dropped ${given.features.length - complete.features.length} out-of-range features`);
    }
    const attribution = layer.attribution ?? linesInColumn(complete, ATTRIBUTION_COLUMN).join('\n');
    const datasetIds = layer.datasetIds ?? linesInColumn(complete, DATASET_COLUMN);
    out.push(
      withZoomRange(
        {
          ...layer,
          ...(attribution ? { attribution } : {}),
          ...(datasetIds.length > 0 ? { datasetIds } : {}),
          // a colour nobody chose stays unchosen, or it would be published to peers
          ...(layer.color === undefined ? {} : { color: asColor(layer.color, DEFAULT_LAYER_COLOR) }),
          ...(layer.sourceGeojson
            ? { geojson: inRangeFeatures(layer.geojson), sourceGeojson: complete }
            : { geojson: complete }),
        },
        layer.zoomRange,
      ),
    );
  }
  return out;
}

function sanitizeMarkers(markers: AgentMarker[]): AgentMarker[] {
  return markers
    .filter((marker) => Math.abs(marker.lon) <= 180 && Math.abs(marker.lat) <= 90)
    .map((marker) => ({ ...marker, color: asColor(marker.color, DEFAULT_LAYER_COLOR) }));
}

// renderers move the view to the layers when the generation is not the last one they framed
export const FRAMED_AT_START_GENERATION = -1;

export const useAgentLayerStore = create<AgentLayerState>((set) => ({
  layers: [],
  rasterLayers: [],
  missingOverlays: [],
  editingRasterId: null,
  markers: [],
  generation: 0,
  frame: null,
  setLayers: (layers) =>
    set((s) => ({ layers: sanitizeLayers(layers), generation: s.generation + 1, frame: null })),
  addLayer: (layer, fit = true) =>
    set((s) => {
      const clean = sanitizeLayers([layer]);
      const known = s.layers.some((l) => l.id === layer.id);
      const isFramed = fit && !isViewHeld();
      return {
        layers: known
          ? s.layers.flatMap((l) => (l.id === layer.id ? clean : [l]))
          : [...s.layers, ...clean],
        generation: isFramed ? s.generation + 1 : s.generation,
        frame: isFramed ? agentLayersBounds(clean) : s.frame,
      };
    }),
  addLayers: (layers) =>
    set((s) => {
      const clean = sanitizeLayers(layers);
      const replaced = new Set(clean.map((l) => l.id));
      // the rest stays in the list, hidden, to switch back on
      const hidden = s.layers
        .filter((l) => !replaced.has(l.id))
        .map((l) => (l.visible === false ? l : { ...l, visible: false }));
      return {
        layers: [...hidden, ...clean],
        generation: s.generation + 1,
        frame: agentLayersBounds(clean),
      };
    }),
  removeLayer: (id) => set((s) => ({ layers: s.layers.filter((l) => l.id !== id) })),
  // generation is left alone: restyling must not reframe the view
  setLayerOpacity: (id, opacity) =>
    set((s) => ({
      layers: s.layers.map((l) =>
        l.id === id ? { ...l, style: { ...l.style, opacity } } : l,
      ),
    })),
  setLayerColor: (id, color) =>
    set((s) => ({
      layers: s.layers.map((l) =>
        l.id === id ? { ...l, color: asColor(color, DEFAULT_LAYER_COLOR) } : l,
      ),
    })),
  setLayerSize: (id, size) =>
    set((s) => ({
      layers: s.layers.map((l) => (l.id === id ? { ...l, style: { ...l.style, ...size } } : l)),
    })),
  setLineHeights: (id, lineHeights) =>
    set((s) => ({
      layers: s.layers.map((l) => (l.id === id ? { ...l, style: { ...l.style, lineHeights } } : l)),
    })),
  setLayerFeatures: (id, geojson) =>
    set((s) => ({
      layers: s.layers.map((l) =>
        l.id === id ? withDrawnFeatures({ ...l, geojson, sourceGeojson: undefined }) : l,
      ),
    })),
  setSymbology: (id, symbology) =>
    set((s) => ({
      layers: s.layers.map((l) =>
        l.id !== id ? l : symbology ? applySymbology(l, symbology) : clearSymbology(l),
      ),
    })),
  setZoomRange: (id, range) =>
    set((s) => ({
      layers: s.layers.map((l) => (l.id === id ? withZoomRange(l, range) : l)),
    })),
  setFeatureDisplay: (id, changes) =>
    set((s) => ({
      layers: s.layers.map((l) => (l.id === id ? withFeatureDisplay(l, changes) : l)),
    })),
  setResultUrl: (id, resultUrl) =>
    set((s) => ({ layers: s.layers.map((l) => (l.id === id ? { ...l, resultUrl } : l)) })),
  addRasterLayer: (layer) =>
    set((s) => ({
      rasterLayers: s.rasterLayers.some((l) => l.id === layer.id)
        ? s.rasterLayers.map((l) => (l.id === layer.id ? layer : l))
        : [...s.rasterLayers, layer],
    })),
  removeRasterLayer: (id) =>
    set((s) => ({
      rasterLayers: s.rasterLayers.filter((l) => l.id !== id),
      editingRasterId: s.editingRasterId === id ? null : s.editingRasterId,
    })),
  setRasterOpacity: (id, opacity) =>
    set((s) => ({
      rasterLayers: s.rasterLayers.map((l) => (l.id === id ? { ...l, opacity } : l)),
    })),
  setRasterCorners: (id, corners) =>
    set((s) => ({
      rasterLayers: s.rasterLayers.map((l) => (l.id === id ? { ...l, corners } : l)),
    })),
  setLayerVisible: (id, visible) =>
    set((s) => ({
      layers: s.layers.map((l) => (l.id === id ? { ...l, visible } : l)),
      rasterLayers: s.rasterLayers.map((l) => (l.id === id ? { ...l, visible } : l)),
    })),
  setEditingRaster: (id) => set({ editingRasterId: id }),
  addMarker: (marker) =>
    set((s) => {
      if (Math.abs(marker.lon) > 180 || Math.abs(marker.lat) > 90) {
        console.warn(`agent marker "${marker.label ?? ''}" dropped: out-of-range coordinates`);
        return s;
      }
      return {
        markers: [
          ...s.markers,
          { ...marker, color: asColor(marker.color, DEFAULT_LAYER_COLOR), id: randomUuid() },
        ],
      };
    }),
  setMarkers: (markers) => set({ markers: sanitizeMarkers(markers) }),
  clearMarkers: () => set({ markers: [] }),
  clear: () =>
    set({
      layers: [],
      rasterLayers: [],
      missingOverlays: [],
      editingRasterId: null,
      markers: [],
      frame: null,
    }),
}));
