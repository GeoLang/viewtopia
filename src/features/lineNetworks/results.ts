import { randomUuid } from '../../lib/randomUuid';
import { type AgentLayer, useAgentLayerStore } from '../../store/agentLayers';
import { applySymbology, columnSymbology } from '../symbology/symbology';
import type { SavedDataset } from './savedLines';

// members of a live map with the same layer id overwrite each other's results
const SESSION = randomUuid();

const RESULT_COLOR = '#f03e3e';
const SAVED_LINES_COLOR = '#4dabf7';

export type ResultKind = 'network' | 'road' | 'facility';

export interface DrawnResult {
  kind: ResultKind;
  name: string;
  features: GeoJSON.Feature[];
  /** null when every result is from a layer the user loaded */
  source: SavedDataset | null;
  shadeColumn?: string;
}

function credit(source: SavedDataset | null): Pick<AgentLayer, 'datasetIds' | 'attribution'> {
  if (!source) return {};
  return {
    datasetIds: [source.dataset.id],
    ...(source.attribution ? { attribution: source.attribution } : {}),
  };
}

export function drawResult({ kind, name, features, source, shadeColumn }: DrawnResult): void {
  const layer: AgentLayer = {
    id: `${kind}-result-${SESSION}`,
    name,
    color: RESULT_COLOR,
    geojson: { type: 'FeatureCollection', features },
    style: { filled: false, stroked: true, lineWidth: 4 },
    ...credit(source),
  };
  const shading = shadeColumn ? columnSymbology(layer, shadeColumn) : null;
  useAgentLayerStore
    .getState()
    .addLayer(shading && 'symbology' in shading ? applySymbology(layer, shading.symbology) : layer);
}

export function drawSavedLines(
  kind: ResultKind,
  source: SavedDataset,
  features: GeoJSON.Feature[],
): void {
  useAgentLayerStore.getState().addLayer(
    {
      id: `${kind}-lines-${SESSION}`,
      name: source.dataset.name,
      color: SAVED_LINES_COLOR,
      geojson: { type: 'FeatureCollection', features },
      style: { filled: false, stroked: true, lineWidth: 2 },
      ...credit(source),
    },
    true,
  );
}

export function pointFeature(
  coordinates: GeoJSON.Position,
  properties: Record<string, unknown>,
): GeoJSON.Feature {
  return { type: 'Feature', geometry: { type: 'Point', coordinates }, properties };
}

export function lengthText(meters: number): string {
  return meters < 1000 ? `${meters.toFixed(1)} m` : `${kmText(meters)} km`;
}

export function kmText(meters: number): string {
  return (meters / 1000).toFixed(3);
}
