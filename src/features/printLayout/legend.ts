import { type AgentLayer, visibleLayers } from '../../store/agentLayers';
import { layerLegend } from '../symbology/layerLegend';
import { symbologyField } from '../symbology/symbology';
import type { LegendGroup } from './page';

/** The legend panel's swatches, grouped for the page: one group per visible layer. */
export function legendGroups(layers: AgentLayer[]): LegendGroup[] {
  return visibleLayers(layers).map((layer) => {
    const field = layer.symbology && symbologyField(layer.symbology);
    return { name: field ? `${layer.name} by ${field}` : layer.name, entries: layerLegend(layer) };
  });
}
