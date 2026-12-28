import { useEffect } from 'react';
import type { MutableRefObject } from 'react';
import type * as maplibregl from 'maplibre-gl';
import { useAppStore } from '../store/app';
import {
  clickFieldsOf,
  fieldRows,
  propsToRows,
  toRow,
  useFeaturePickerStore,
} from '../store/featurePicker';
import { getActiveDeckOverlay } from '../viewer/registry';
import {
  AGENT_LABEL_SOURCE_PREFIX,
  AGENT_LAYER_SOURCE_PREFIX as AGENT_PREFIX,
  agentLayerId,
  OGC_LAYER_SOURCE_PREFIX,
} from '../store/agentLayerNames';
import { useMapVisitor } from '../live/visitor';
import { useMeasureStore } from '../store/measure';

/** Agent points draw at a 5px radius; querying a bare point makes them near-unclickable. */
const PICK_TOLERANCE = 8;

const pickBox = (p: maplibregl.Point): [maplibregl.PointLike, maplibregl.PointLike] => [
  [p.x - PICK_TOLERANCE, p.y - PICK_TOLERANCE],
  [p.x + PICK_TOLERANCE, p.y + PICK_TOLERANCE],
];

/**
 * Properties of the deck overlay's topmost layer at a point, or null. Deck
 * layers are custom style layers, so queryRenderedFeatures never sees them.
 */
function pickDeckProps(p: maplibregl.Point): Record<string, unknown> | null {
  const overlay = getActiveDeckOverlay();
  if (!overlay) return null;
  const info = overlay.pickObject({ x: p.x, y: p.y, radius: PICK_TOLERANCE });
  const props = (info?.object as { properties?: Record<string, unknown> } | undefined)
    ?.properties;
  return props ?? null;
}

/**
 * MapLibre binding for the feature picker. While the picker is enabled, a left
 * click reads the clicked feature's properties into the store, preferring the
 * agent's layers over basemap fill so clicking a result doesn't select the road
 * underneath it. Deck overlay layers sit on the same map and the same click, so
 * they are picked here too rather than through a second handler.
 */
export function useFeaturePickerMapLibre(
  mapRef: MutableRefObject<maplibregl.Map | null>,
) {
  const renderer = useAppStore((s) => s.renderer);
  const activeTab = useAppStore((s) => s.activeTab);
  const visitor = useMapVisitor();

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    // Hover affordance: MapLibre has no built-in picking cursor, and the layers
    // come and go with each spec, so query on move rather than bind per layer.
    // The interleaved deck overlay stamps the shared canvas cursor every move,
    // so publish hover state for its getCursor instead of writing the style
    // here (a direct write would be overwritten immediately). Only agent layers
    // and deck objects count: a vector basemap has features at almost every
    // pixel, so counting those would show the pointer everywhere.
    const onMouseMove = (e: maplibregl.MapMouseEvent) => {
      const { enabled, hovering, setHovering } = useFeaturePickerStore.getState();
      if (!enabled) {
        if (hovering) setHovering(false);
        return;
      }
      const agentLayerIds = (map.getStyle()?.layers ?? [])
        .filter((l) => l.id.startsWith(AGENT_PREFIX))
        .map((l) => l.id);
      const over =
        (agentLayerIds.length > 0 &&
          map.queryRenderedFeatures(pickBox(e.point), { layers: agentLayerIds }).length > 0) ||
        pickDeckProps(e.point) !== null;
      if (over !== hovering) setHovering(over);
    };

    const onClick = (e: maplibregl.MapMouseEvent) => {
      if (!useFeaturePickerStore.getState().enabled) return;
      if (useMeasureStore.getState().mode !== null) return;
      const { lng, lat } = e.lngLat.wrap();
      useFeaturePickerStore.getState().setPlace([lng, lat]);

      // A deck layer draws over the basemap, so it answers the click first
      const deckProps = pickDeckProps(e.point);
      if (deckProps) {
        useFeaturePickerStore.getState().setSelected(propsToRows(deckProps));
        return;
      }

      const hits = map
        .queryRenderedFeatures(pickBox(e.point))
        .filter((f) => !f.layer?.id?.startsWith(AGENT_LABEL_SOURCE_PREFIX));
      const agentFeature = hits.find((f) => f.layer?.id?.startsWith(AGENT_PREFIX));
      const feature =
        agentFeature ??
        (visitor ? hits.find((f) => f.layer?.id?.startsWith(OGC_LAYER_SOURCE_PREFIX)) : hits[0]);

      if (!feature) {
        useFeaturePickerStore.getState().setSelected(null);
        return;
      }

      const properties = feature.properties ?? {};
      const clickFields = agentFeature && clickFieldsOf(agentLayerId(agentFeature.source));
      const rows = clickFields ? fieldRows(properties, clickFields) : propsToRows(properties);
      if (rows.length === 0) rows.push(toRow('(no properties)', ''));
      useFeaturePickerStore.getState().setSelected(rows);
    };

    map.on('click', onClick);
    map.on('mousemove', onMouseMove);
    return () => {
      map.off('click', onClick);
      map.off('mousemove', onMouseMove);
      useFeaturePickerStore.getState().setHovering(false);
    };
  }, [mapRef, renderer, activeTab, visitor]);
}
