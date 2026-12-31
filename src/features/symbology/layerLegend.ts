import { layerColor, layerStyle, type AgentLayer } from '../../store/agentLayers';
import { geometryKinds, hasSizeSet, legendEntries, type LegendEntry } from './symbology';

const SINGLE_COLOUR_LABEL = 'single colour';

export interface LayerLegendEntry extends LegendEntry {
  outline?: { color: string; width: number };
}

export function layerLegend(layer: AgentLayer): LayerLegendEntry[] {
  const kinds = geometryKinds(layer.sourceGeojson ?? layer.geojson);
  const style = layerStyle(layer);
  const hasRadius = kinds.includes('point') && hasSizeSet(layer, 'radius');
  const hasLineWidth = hasSizeSet(layer, 'lineWidth');
  const entries = layer.symbology
    ? legendEntries(layer.symbology)
    : [{ color: layerColor(layer), label: SINGLE_COLOUR_LABEL }];
  return entries.map(({ color, label, radius = style.radius, lineWidth = style.lineWidth }) => ({
    color,
    label,
    ...(hasRadius ? { radius } : {}),
    ...(hasLineWidth && kinds.includes('line') ? { lineWidth } : {}),
    ...(hasLineWidth && kinds.includes('polygon') ? { outline: { color: layerColor(layer), width: lineWidth } } : {}),
  }));
}
