import { useEffect, useMemo, useRef } from 'react';
import type { MutableRefObject } from 'react';
import L from 'leaflet';
import {
  FRAMED_AT_START_GENERATION,
  useAgentLayerStore,
  drawnAtZoom,
  layerColor,
  layerStyle,
  visibleLayers,
  type AgentLayer,
} from '../store/agentLayers';
import {
  MARKER_RADIUS_KEY,
  STROKE_WIDTH_KEY,
  simplestyleColor,
  simplestyleNumber,
} from '../features/symbology/symbology';
import { useLayerOrder } from '../store/layerOrder';
import { usePaneHiddenLayerIds, VIEWER_PANE } from '../store/splitView';
import { agentLayersBounds } from './agentLayerBounds';
import {
  LABEL_HEIGHT,
  MARKER_NUMBER_SIZE,
  MARKER_TITLE_SIZE,
  NUMBERED_MARKER_RADIUS,
  labelsWithRoom,
  markersWithRoom,
  titlePosition,
  titleSides,
} from '../lib/markerLayout';
import { measuredLabels, type MeasuredLabel } from '../features/featureDisplay/featureLabels';
import { bboxOfCorners } from '../overlay/georeference';

const CROWDED_SCALE = 0.45;

const TITLE_STYLE = `white-space:nowrap;color:#fff;font:${MARKER_TITLE_SIZE}px sans-serif;text-shadow:0 0 3px #111827,0 0 3px #111827,0 0 3px #111827;`;

interface NumberedMarker {
  number: number;
  marker: L.Marker;
  disc: HTMLElement;
  title: HTMLElement;
}

function numberedMarker(
  layer: AgentLayer,
  feature: GeoJSON.Feature,
  position: L.LatLng,
  number: number,
): NumberedMarker {
  const disc = document.createElement('div');
  disc.textContent = String(number);
  disc.style.cssText = `width:100%;height:100%;box-sizing:border-box;border-radius:50%;border:3px solid;background:#fff;color:#111827;font:bold ${MARKER_NUMBER_SIZE}px/18px sans-serif;text-align:center;`;
  disc.style.borderColor = simplestyleColor(feature, 'marker-color', layerColor(layer));
  const title = document.createElement('div');
  const titleField = layer.style?.markerTitleField;
  title.textContent = titleField ? String(feature.properties?.[titleField] ?? '') : '';
  title.style.cssText = `position:absolute;${TITLE_STYLE}`;
  const html = document.createElement('div');
  html.style.height = '100%';
  html.append(disc, title);
  const size = NUMBERED_MARKER_RADIUS * 2 + 2;
  const marker = L.marker(position, {
    icon: L.divIcon({ className: '', html, iconSize: [size, size] }),
    zIndexOffset: 1000 - number,
  });
  return { number, marker, disc, title };
}

function placeTitles(map: L.Map, numbered: NumberedMarker[]): void {
  const markers = numbered.map(({ marker }) => map.latLngToContainerPoint(marker.getLatLng()));
  const titles = numbered.map(({ title }) => ({ width: title.offsetWidth, height: title.offsetHeight }));
  const hasRoom = markersWithRoom(markers, NUMBERED_MARKER_RADIUS);
  numbered.forEach(({ disc }, index) => {
    // the number of a crowded site comes back when the map zooms in
    disc.style.transform = hasRoom[index] ? '' : `scale(${CROWDED_SCALE})`;
    disc.style.color = hasRoom[index] ? '#111827' : 'transparent';
  });
  const { x: width, y: height } = map.getSize();
  const sides = titleSides(markers, titles, NUMBERED_MARKER_RADIUS, { width, height });
  numbered.forEach(({ title }, index) => {
    const side = sides[index];
    title.style.visibility = side ? 'visible' : 'hidden';
    if (!side) return;
    const center = { x: NUMBERED_MARKER_RADIUS + 1, y: NUMBERED_MARKER_RADIUS + 1 };
    const { x, y } = titlePosition(center, side, titles[index], NUMBERED_MARKER_RADIUS);
    title.style.left = `${x}px`;
    title.style.top = `${y}px`;
  });
}

function labelMarker({ text, position: [lng, lat], gap, width }: MeasuredLabel): L.Marker {
  const html = document.createElement('div');
  html.textContent = text;
  html.style.cssText = TITLE_STYLE;
  return L.marker([lat, lng], {
    interactive: false,
    icon: L.divIcon({
      className: '',
      html,
      iconSize: [width, LABEL_HEIGHT],
      iconAnchor: [width / 2, gap === null ? LABEL_HEIGHT / 2 : -gap],
    }),
  });
}

const ORDERED_PANE = 'ordered-layers';
// leaflet draws base tiles at 200, and annotations and markers from 400
const ORDERED_PANE_Z_INDEX = 300;

export function paneAt(map: L.Map, place: number): string {
  if (!map.getPane(ORDERED_PANE)) {
    map.createPane(ORDERED_PANE).style.zIndex = String(ORDERED_PANE_Z_INDEX);
  }
  const name = `${ORDERED_PANE}-${place}`;
  if (!map.getPane(name)) {
    map.createPane(name, map.getPane(ORDERED_PANE)).style.zIndex = String(place);
  }
  return name;
}

/**
 * Draws the agent's ui_spec layers and markers on a Leaflet map, the 2D Map tab
 * or a compare pane, so the set stays on screen when the user switches away
 * from a globe renderer. useLeaflet swaps the instance whenever the tab or the
 * pane's renderer changes, and renders again when it does, so every effect
 * keys on the instance and re-adds everything against the fresh one. Layers
 * this pane hides are left out of it.
 */
export function useAgentLayersLeaflet(
  mapRef: MutableRefObject<L.Map | null>,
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

  useEffect(() => {
    if (!map) return;
    const objs = markers.map((m) => {
      const dot = L.circleMarker([m.lat, m.lon], {
        radius: 6,
        color: '#ffffff',
        weight: 2,
        fillColor: m.color,
        fillOpacity: 1,
      }).addTo(map);
      // a string tooltip is parsed as html, and the label is written by the
      // agent, so it goes in as a text node the way the other renderers do it
      if (m.label) {
        const text = document.createElement('span');
        text.textContent = m.label;
        dot.bindTooltip(text, { permanent: true, direction: 'top' });
      }
      return dot;
    });
    return () => {
      for (const o of objs) o.remove();
    };
  }, [markers, map]);

  useEffect(() => {
    if (!map) return;
    // leaflet drapes onto a rectangle only, so a dragged quad shows as its
    // envelope here; corner dragging is a MapLibre feature
    const overlays = rasterLayers.filter((l) => l.visible).map((layer) => {
      const [west, south, east, north] = bboxOfCorners(layer.corners);
      return L.imageOverlay(
        layer.url,
        [
          [south, west],
          [north, east],
        ],
        { opacity: layer.opacity, pane: paneAt(map, order.indexOf(layer.id)) },
      ).addTo(map);
    });
    return () => {
      for (const o of overlays) o.remove();
    };
  }, [rasterLayers, order, map]);

  useEffect(() => {
    if (!map) return;

    const drawn = paneLayers.map((layer) => {
      const style = layerStyle(layer);
      const color = layerColor(layer);
      const numbered: NumberedMarker[] = [];
      const pane = paneAt(map, order.indexOf(layer.id));
      const object = L.geoJSON(layer.geojson, {
        pane,
        // a callback, not an object, so a classified layer's per-feature colour
        // is read off the feature's simplestyle properties
        style: (feature) => {
          // leaflet applies this to the circles of pointToLayer too
          if (feature?.geometry.type === 'Point' || feature?.geometry.type === 'MultiPoint') return {};
          return {
            color: simplestyleColor(feature, 'stroke', color),
            weight: simplestyleNumber(feature, STROKE_WIDTH_KEY, style.lineWidth),
            fillColor: simplestyleColor(feature, 'fill', color),
            fillOpacity: style.opacity,
            fill: style.filled,
            stroke: style.stroked,
          };
        },
        pointToLayer: (feature, latlng) => {
          const numberField = layer.style?.markerNumberField;
          const number = numberField ? feature.properties?.[numberField] : null;
          if (typeof number === 'number') {
            const site = numberedMarker(layer, feature, latlng, number);
            numbered.push(site);
            return site.marker;
          }
          return L.circleMarker(latlng, {
            pane,
            radius: simplestyleNumber(feature, MARKER_RADIUS_KEY, style.radius),
            color: '#ffffff',
            weight: 1,
            fillColor: simplestyleColor(feature, 'marker-color', color),
            fillOpacity: 1,
          });
        },
      });
      numbered.sort((first, second) => first.number - second.number);
      return { layer, object, numbered };
    });

    const labelled = paneLayers.map((layer) => ({ layer, labels: measuredLabels(layer) }));
    const shownLabels = L.layerGroup().addTo(map);
    const placeLabels = () => {
      const labels = labelled.flatMap(({ layer, labels }) =>
        drawnAtZoom(layer, map.getZoom()) ? labels : [],
      );
      const points = labels.map(({ position: [lng, lat] }) => map.latLngToContainerPoint([lat, lng]));
      const { x: width, y: height } = map.getSize();
      const hasRoom = labelsWithRoom(points, labels, { width, height });
      shownLabels.clearLayers();
      for (const label of labels.filter((_, index) => hasRoom[index])) {
        shownLabels.addLayer(labelMarker(label));
      }
    };

    // Leaflet has no scale range of its own, so a layer outside its zoom range
    // comes off the map and goes back on when the zoom returns.
    const showForZoom = () => {
      const zoom = map.getZoom();
      for (const { layer, object } of drawn) {
        if (drawnAtZoom(layer, zoom)) object.addTo(map);
        else object.remove();
      }
      placeShownTitles();
    };
    const placeShownTitles = () => {
      placeTitles(
        map,
        drawn.filter(({ object }) => map.hasLayer(object)).flatMap(({ numbered }) => numbered),
      );
    };
    showForZoom();
    placeLabels();
    map.on('moveend', placeLabels);
    map.on('zoomend', showForZoom);
    map.on('moveend', placeShownTitles);

    // Frame only when a new spec arrives, never on a plain map swap.
    const bounds = frame ?? agentLayersBounds(paneLayers.filter(({ liveFeed }) => !liveFeed));
    if (generation === FRAMED_AT_START_GENERATION) framedRef.current = generation;
    if (bounds && framedRef.current !== generation) {
      framedRef.current = generation;
      map.fitBounds(
        [
          [bounds[1], bounds[0]],
          [bounds[3], bounds[2]],
        ],
        { padding: [60, 60], maxZoom: 17, animate: false },
      );
    }

    return () => {
      map.off('zoomend', showForZoom);
      map.off('moveend', placeShownTitles);
      map.off('moveend', placeLabels);
      shownLabels.remove();
      // the map may already be gone (leaving the tab removes it), and Leaflet's
      // remove() is a no-op once the layer is detached
      for (const { object } of drawn) object.remove();
    };
  }, [paneLayers, order, generation, frame, map]);
}
