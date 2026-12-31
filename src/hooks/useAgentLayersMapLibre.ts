import { useEffect, useMemo, useRef } from 'react';
import type { MutableRefObject } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { ExpressionFilterSpecification, ExpressionSpecification } from 'maplibre-gl';
import {
  FRAMED_AT_START_GENERATION,
  useAgentLayerStore,
  layerColor,
  layerStyle,
  visibleLayers,
  ZOOM_LIMITS,
  type AgentLayer,
  type AgentMarker,
  type AgentRasterLayer,
} from '../store/agentLayers';
import { layerOrder, useLayerOrder } from '../store/layerOrder';
import { usePaneHiddenLayerIds, VIEWER_PANE } from '../store/splitView';
import { MARKER_RADIUS_KEY, STROKE_WIDTH_KEY } from '../features/symbology/symbology';
import {
  MARKER_NUMBER_SIZE,
  MARKER_TITLE_SIZE,
  NUMBERED_MARKER_RADIUS,
} from '../lib/markerLayout';
import { agentLayersBounds } from './agentLayerBounds';
import { stackMapLibreLayers } from './layerStackMapLibre';
import { featureLabels } from '../features/featureDisplay/featureLabels';
import {
  AGENT_LABEL_SOURCE_PREFIX as LABEL_PREFIX,
  AGENT_LAYER_SOURCE_PREFIX as PREFIX,
  AGENT_RASTER_SOURCE_PREFIX as RASTER_PREFIX,
} from '../store/agentLayerNames';

const OWN_PREFIXES = [PREFIX, RASTER_PREFIX, LABEL_PREFIX];
const isOwn = (id: string) => OWN_PREFIXES.some((prefix) => id.startsWith(prefix));
// openfreemap and the bundled protomaps fonts both have it
const MARKER_FONT = ['Noto Sans Regular'];

/**
 * A classified layer carries its colour, and its point radius where the
 * symbology sizes points, on each feature as a simplestyle property, so the
 * paint reads that and falls back to what the layer draws otherwise.
 */
export function featureValue(key: string, fallback: string | number): ExpressionSpecification {
  return ['coalesce', ['get', key], fallback];
}

const NUMBER_DISC = 'agent-number-disc';
// maplibre puts the edge of a signed distance image at 0.75 and takes 1 off it over 8 pixels outward
const SDF_EDGE = 0.75;
const SDF_PIXELS = 8;
const DISC_RING_WIDTH = 3;

function numberDisc(): { width: number; height: number; data: Uint8ClampedArray } {
  const size = (NUMBERED_MARKER_RADIUS + DISC_RING_WIDTH + 1) * 2;
  const data = new Uint8ClampedArray(size * size * 4);
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const fromCenter = Math.hypot(column + 0.5 - size / 2, row + 0.5 - size / 2);
      const outside = (fromCenter - NUMBERED_MARKER_RADIUS) / SDF_PIXELS;
      data[(row * size + column) * 4 + 3] = Math.round(255 * (SDF_EDGE - outside));
    }
  }
  return { width: size, height: size, data };
}

const TITLE_PAINT = { 'text-color': '#ffffff', 'text-halo-color': '#111827', 'text-halo-width': 2 };

function labelPoints(layer: AgentLayer): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: featureLabels(layer).map(({ text, position, gap }) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: position },
      properties: {
        text,
        anchor: gap === null ? 'center' : 'top',
        offset: (gap ?? 0) / MARKER_TITLE_SIZE,
      },
    })),
  };
}

function addLabels(map: maplibregl.Map, layer: AgentLayer): void {
  if (!layer.labelField) return;
  const source = `${LABEL_PREFIX}${layer.id}`;
  const { min: minzoom, max: maxzoom } = layer.zoomRange ?? ZOOM_LIMITS;
  // maplibre labels a polygon once per tile it crosses, so each text gets a point of its own
  map.addSource(source, { type: 'geojson', data: labelPoints(layer) });
  map.addLayer({
    id: source,
    type: 'symbol',
    source,
    minzoom,
    maxzoom,
    layout: {
      'text-field': ['get', 'text'],
      'text-font': MARKER_FONT,
      'text-size': MARKER_TITLE_SIZE,
      'text-anchor': ['get', 'anchor'],
      'text-radial-offset': ['get', 'offset'],
    },
    paint: TITLE_PAINT,
  });
}

function addNumberedMarkers(map: maplibregl.Map, source: string, layer: AgentLayer, numberField: string): void {
  const { min: minzoom, max: maxzoom } = layer.zoomRange ?? ZOOM_LIMITS;
  const number: ExpressionSpecification = ['get', numberField];
  const filter: ExpressionFilterSpecification = [
    'all',
    ['==', ['geometry-type'], 'Point'],
    ['==', ['typeof', number], 'number'],
  ];
  const titleField = layer.style?.markerTitleField;
  if (titleField) {
    map.addLayer({
      id: `${source}-title`,
      type: 'symbol',
      source,
      minzoom,
      maxzoom,
      filter,
      layout: {
        'text-field': ['to-string', ['get', titleField]],
        'text-font': MARKER_FONT,
        'text-size': MARKER_TITLE_SIZE,
        'text-variable-anchor': [
          'left',
          'right',
          'top',
          'bottom',
          'top-left',
          'top-right',
          'bottom-left',
          'bottom-right',
        ],
        'text-radial-offset': 1.6,
        'text-justify': 'auto',
        'symbol-sort-key': number,
      },
      paint: TITLE_PAINT,
    });
  }
  if (!map.hasImage(NUMBER_DISC)) map.addImage(NUMBER_DISC, numberDisc(), { sdf: true });
  // maplibre places the topmost symbol layer first, so a title never displaces a number
  map.addLayer({
    id: `${source}-number`,
    type: 'symbol',
    source,
    minzoom,
    maxzoom,
    filter,
    layout: {
      'icon-image': NUMBER_DISC,
      'icon-padding': 0,
      'text-field': ['to-string', number],
      'text-font': MARKER_FONT,
      'text-size': MARKER_NUMBER_SIZE,
      'symbol-sort-key': number,
    },
    paint: {
      'icon-color': '#ffffff',
      'icon-halo-color': featureValue('marker-color', layerColor(layer)),
      'icon-halo-width': DISC_RING_WIDTH,
      'text-color': '#111827',
      'text-halo-color': '#111827',
      'text-halo-width': 0.4,
    },
  });
}

const FEATURE_KEYS = ['geojson', 'sourceGeojson'];

function differsInFeaturesOnly(before: AgentLayer, after: AgentLayer): boolean {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])] as (keyof AgentLayer)[];
  return keys.every((key) => before[key] === after[key] || FEATURE_KEYS.includes(key));
}

// a source that is removed and added again is blank until its tiles are cut
function moveFeatures(map: maplibregl.Map, before: AgentLayer[], after: AgentLayer[]): boolean {
  const changed = after.filter((layer, index) => layer !== before[index]);
  const isPossible =
    changed.length > 0 &&
    before.length === after.length &&
    after.every((layer, index) => before[index] === layer || differsInFeaturesOnly(before[index], layer)) &&
    changed.every(({ id }) => map.getSource(`${PREFIX}${id}`));
  if (!isPossible) return false;
  for (const layer of changed) {
    map.getSource<maplibregl.GeoJSONSource>(`${PREFIX}${layer.id}`)?.setData(layer.geojson);
    map.getSource<maplibregl.GeoJSONSource>(`${LABEL_PREFIX}${layer.id}`)?.setData(labelPoints(layer));
  }
  return true;
}

/** Colored dot + optional label, matching the Cesium marker look. */
export function markerElement(m: AgentMarker): HTMLElement {
  const el = document.createElement('div');
  el.style.cssText = 'display:flex;flex-direction:column;align-items:center;';
  if (m.label) {
    const text = document.createElement('div');
    text.textContent = m.label;
    text.style.cssText =
      'color:#fff;font:14px sans-serif;text-shadow:0 0 3px #000;margin-bottom:2px;white-space:nowrap;';
    el.appendChild(text);
  }
  const dot = document.createElement('div');
  dot.style.cssText = 'width:12px;height:12px;border-radius:50%;border:2px solid #fff;';
  // assigned rather than interpolated into the css above: the colour is the
  // agent's, and a property assignment drops a value that carries more than one
  dot.style.background = m.color;
  el.appendChild(dot);
  return el;
}

/**
 * Draws the agent's ui_spec layers and markers on a MapLibre map, the viewer or
 * a compare pane, so switching renderers keeps them. useMapLibre swaps the
 * instance whenever the tab or the pane's renderer changes, and renders again
 * when it does, so every effect keys on the instance and re-adds everything
 * against the fresh one. Layers this pane hides are left out of it.
 */
export function useAgentLayersMapLibre(
  mapRef: MutableRefObject<maplibregl.Map | null>,
  paneIndex = VIEWER_PANE,
) {
  const layers = useAgentLayerStore((s) => s.layers);
  const rasterLayers = useAgentLayerStore((s) => s.rasterLayers);
  const markers = useAgentLayerStore((s) => s.markers);
  const generation = useAgentLayerStore((s) => s.generation);
  const frame = useAgentLayerStore((s) => s.frame);
  const order = useLayerOrder();
  const hiddenLayerIds = usePaneHiddenLayerIds(paneIndex);
  const paneLayers = useMemo(
    () => visibleLayers(layers).filter((layer) => !hiddenLayerIds.includes(layer.id)),
    [layers, hiddenLayerIds],
  );
  const map = mapRef.current;
  const framedRef = useRef(FRAMED_AT_START_GENERATION);
  const appliedRef = useRef<{ map: maplibregl.Map; paneLayers: AgentLayer[]; rasterLayers: AgentRasterLayer[] } | null>(null);

  // Markers are DOM overlays, so they survive basemap setStyle; just rebuild
  // the small set whenever the store changes or the map remounts.
  useEffect(() => {
    if (!map) return;
    const objs = markers.map((m) =>
      new maplibregl.Marker({ element: markerElement(m) }).setLngLat([m.lon, m.lat]).addTo(map),
    );
    return () => {
      for (const o of objs) o.remove();
    };
  }, [markers, map]);

  useEffect(() => {
    if (!map) return;

    let isApplied = false;
    const apply = () => {
      isApplied = true;
      appliedRef.current = { map, paneLayers, rasterLayers };
      // Drop everything we previously added, then redraw from the store.
      for (const layer of map.getStyle()?.layers ?? []) {
        if (isOwn(layer.id)) map.removeLayer(layer.id);
      }
      for (const id of Object.keys(map.getStyle()?.sources ?? {})) {
        if (isOwn(id)) map.removeSource(id);
      }

      for (const layer of rasterLayers) {
        if (!layer.visible) continue;
        const src = `${RASTER_PREFIX}${layer.id}`;
        // an image source takes any quad, so a dragged corner needs no resampling
        map.addSource(src, {
          type: 'image',
          url: layer.url,
          coordinates: layer.corners,
        });
        map.addLayer({
          id: `${src}-raster`,
          type: 'raster',
          source: src,
          paint: { 'raster-opacity': layer.opacity },
        });
      }

      for (const layer of paneLayers) {
        const src = `${PREFIX}${layer.id}`;
        const style = layerStyle(layer);
        const color = layerColor(layer);
        // the store's zoom range is already MapLibre's own, and the limits it
        // falls back to are MapLibre's defaults, so this can go on unconditionally
        const { min: minzoom, max: maxzoom } = layer.zoomRange ?? ZOOM_LIMITS;
        map.addSource(src, { type: 'geojson', data: layer.geojson });
        // One source can hold mixed geometry, so add a layer per kind.
        if (style.filled) {
          map.addLayer({
            id: `${src}-fill`,
            type: 'fill',
            source: src,
            minzoom,
            maxzoom,
            filter: ['==', ['geometry-type'], 'Polygon'],
            paint: {
              'fill-color': featureValue('fill', color),
              'fill-opacity': style.opacity,
            },
          });
        }
        if (style.stroked) {
          map.addLayer({
            id: `${src}-line`,
            type: 'line',
            source: src,
            minzoom,
            maxzoom,
            filter: ['in', ['geometry-type'], ['literal', ['LineString', 'Polygon']]],
            paint: {
              'line-color': featureValue('stroke', color),
              'line-width': featureValue(STROKE_WIDTH_KEY, style.lineWidth),
            },
          });
        }
        map.addLayer({
          id: `${src}-circle`,
          type: 'circle',
          source: src,
          minzoom,
          maxzoom,
          filter: ['==', ['geometry-type'], 'Point'],
          paint: {
            'circle-color': featureValue('marker-color', color),
            'circle-radius': featureValue(MARKER_RADIUS_KEY, style.radius),
            'circle-stroke-color': '#ffffff',
            'circle-stroke-width': 1,
          },
        });
        const numberField = layer.style?.markerNumberField;
        if (numberField) addNumberedMarkers(map, src, layer, numberField);
      }
      for (const layer of paneLayers) addLabels(map, layer);
      stackMapLibreLayers(map, layerOrder());

      const bounds = frame ?? agentLayersBounds(paneLayers.filter(({ liveFeed }) => !liveFeed));
      if (generation === FRAMED_AT_START_GENERATION) framedRef.current = generation;
      if (bounds && framedRef.current !== generation) {
        framedRef.current = generation;
        map.fitBounds(bounds, { padding: 60, maxZoom: 17, duration: 0 });
      }
    };

    // A basemap change calls setStyle, which drops every source and layer with
    // it, so re-add ours whenever a reloaded style comes back without them. It
    // also catches a layer taken off the store while the style reported
    // unloaded, where the branch below can only wait for a `load` that already
    // fired, which used to leave the removed layer drawn for good.
    // `styledata` only ever fires mid-load (isStyleLoaded false), so `idle` is
    // the one that catches a settled style; it no-ops once the map matches.
    const reapplyIfChanged = () => {
      if (!map.isStyleLoaded()) return;
      const drawn = Object.keys(map.getStyle()?.sources ?? {}).filter(
        (id) => id.startsWith(PREFIX) || id.startsWith(RASTER_PREFIX),
      );
      const wanted = [
        ...paneLayers.map((layer) => `${PREFIX}${layer.id}`),
        ...rasterLayers
          .filter((layer) => layer.visible)
          .map((layer) => `${RASTER_PREFIX}${layer.id}`),
      ];
      const same = drawn.length === wanted.length && wanted.every((id) => drawn.includes(id));
      // the same layers with new features have the same source ids
      if (!isApplied || !same) apply();
    };

    const applied = appliedRef.current;
    const isMoved =
      applied?.map === map &&
      applied.rasterLayers === rasterLayers &&
      framedRef.current === generation &&
      moveFeatures(map, applied.paneLayers, paneLayers);
    if (isMoved) {
      isApplied = true;
      appliedRef.current = { map, paneLayers, rasterLayers };
    } else if (map.isStyleLoaded()) apply();
    else map.on('load', apply);
    map.on('styledata', reapplyIfChanged);
    map.on('idle', reapplyIfChanged);

    return () => {
      map.off('load', apply);
      map.off('styledata', reapplyIfChanged);
      map.off('idle', reapplyIfChanged);
    };
  }, [paneLayers, rasterLayers, generation, frame, map]);

  useEffect(() => {
    if (map) stackMapLibreLayers(map, order);
  }, [order, map]);
}
