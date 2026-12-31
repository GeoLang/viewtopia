import type * as maplibregl from 'maplibre-gl';
import {
  AGENT_LABEL_SOURCE_PREFIX,
  AGENT_LAYER_SOURCE_PREFIX,
  AGENT_RASTER_SOURCE_PREFIX,
  OGC_LAYER_SOURCE_PREFIX,
} from '../store/agentLayerNames';

const SOURCE_PREFIXES = [
  AGENT_LAYER_SOURCE_PREFIX,
  AGENT_LABEL_SOURCE_PREFIX,
  AGENT_RASTER_SOURCE_PREFIX,
  OGC_LAYER_SOURCE_PREFIX,
];

export function stackMapLibreLayers(map: maplibregl.Map, order: string[]): void {
  const styleLayers = map.getStyle()?.layers ?? [];
  const drawn = styleLayers.flatMap((styleLayer) => {
    if (!('source' in styleLayer) || typeof styleLayer.source !== 'string') return [];
    const { id, type, source } = styleLayer;
    const prefix = SOURCE_PREFIXES.find((candidate) => source.startsWith(candidate));
    if (!prefix) return [];
    // labels and site numbers are drawn over every layer
    const place = type === 'symbol' ? order.length : order.indexOf(source.slice(prefix.length));
    return [{ id, place }];
  });
  const stacked = [...drawn].sort((left, right) => left.place - right.place);
  if (stacked.every(({ id }, index) => id === drawn[index].id)) return;

  const drawnIds = new Set(drawn.map(({ id }) => id));
  const lowest = styleLayers.findIndex(({ id }) => drawnIds.has(id));
  // drawing and measuring layers stay on top
  const above = styleLayers.slice(lowest).find(({ id }) => !drawnIds.has(id))?.id;
  for (const { id } of stacked) map.moveLayer(id, above);
}
