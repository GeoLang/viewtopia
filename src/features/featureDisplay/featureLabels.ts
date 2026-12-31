import { pointOnFeature } from '@turf/turf';
import { MARKER_TITLE_SIZE } from '../../lib/markerLayout';
import { layerStyle, type AgentLayer } from '../../store/agentLayers';
import { MARKER_RADIUS_KEY, simplestyleNumber } from '../symbology/symbology';

const GAP_UNDER_POINT = 4;

export interface FeatureLabel {
  text: string;
  position: [lng: number, lat: number];
  /** Pixels from the position down to the text. Null centres the text on the position. */
  gap: number | null;
  properties: GeoJSON.GeoJsonProperties;
}

export function featureLabels(layer: AgentLayer): FeatureLabel[] {
  const { labelField } = layer;
  if (!labelField) return [];
  const { radius } = layerStyle(layer);
  return layer.geojson.features.flatMap((feature) => {
    const value: unknown = feature.properties?.[labelField];
    if (value == null || value === '') return [];
    const isPoint = feature.geometry.type === 'Point' || feature.geometry.type === 'MultiPoint';
    const [lng, lat] = pointOnFeature(feature).geometry.coordinates;
    return [
      {
        text: String(value),
        position: [lng, lat] as [number, number],
        gap: isPoint
          ? simplestyleNumber(feature, MARKER_RADIUS_KEY, radius) + GAP_UNDER_POINT
          : null,
        properties: feature.properties,
      },
    ];
  });
}

export interface MeasuredLabel extends FeatureLabel {
  width: number;
}

export function measuredLabels(layer: AgentLayer): MeasuredLabel[] {
  const labels = featureLabels(layer);
  if (labels.length === 0) return [];
  const context = document.createElement('canvas').getContext('2d')!;
  context.font = `${MARKER_TITLE_SIZE}px sans-serif`;
  return labels.map((label) => ({ ...label, width: context.measureText(label.text).width }));
}
