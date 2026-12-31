import type { LayerBounds } from '../../hooks/agentLayerBounds';
import { flyToBounds } from '../../lib/flyToBounds';
import { randomUuid } from '../../lib/randomUuid';
import { useAgentLayerStore, type AgentLayer } from '../../store/agentLayers';
import { applySymbology, buildGraduated, defaultGraduated, type GraduatedSymbology } from '../symbology/symbology';

const OUTLINE_COLOR = '#1e293b';

function areaColors(layer: AgentLayer, valueField: string): GraduatedSymbology | null {
  const symbology = defaultGraduated(layer, valueField);
  // a few large countries leave equal classes almost empty
  return symbology?.method === 'equal' ? buildGraduated(layer, valueField, 'quantile') : symbology;
}

interface ColouredAreas {
  name: string;
  attribution: string;
  features: GeoJSON.Feature[];
  valueField: string;
  view: LayerBounds;
}

export function addAreaLayer({ name, attribution, features, valueField, view }: ColouredAreas): void {
  const layer: AgentLayer = {
    id: randomUuid(),
    name,
    color: OUTLINE_COLOR,
    style: { opacity: 0.8, lineWidth: 0.5 },
    geojson: { type: 'FeatureCollection', features },
    attribution,
  };
  const symbology = areaColors(layer, valueField);
  useAgentLayerStore.getState().addLayer(symbology ? applySymbology(layer, symbology) : layer, false);
  flyToBounds(view);
}
