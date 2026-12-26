import type { AgentLayer } from '../../store/agentLayers';
import type { RuleOp } from '../symbology/symbology';

export interface FeatureCondition {
  field: string;
  op: RuleOp;
  /** Compared numerically when both sides parse as numbers, as text otherwise. */
  value: string;
}

export function matchesCondition(
  properties: GeoJSON.GeoJsonProperties,
  condition: FeatureCondition,
): boolean {
  const v = properties?.[condition.field];
  if (v == null) return false;
  const num = Number(condition.value);
  const numeric =
    typeof v === 'number' &&
    Number.isFinite(v) &&
    condition.value.trim() !== '' &&
    Number.isFinite(num);
  switch (condition.op) {
    case '==':
      return numeric ? v === num : String(v) === condition.value;
    case '!=':
      return numeric ? v !== num : String(v) !== condition.value;
    case '<':
      return numeric && v < num;
    case '<=':
      return numeric && v <= num;
    case '>':
      return numeric && v > num;
    case '>=':
      return numeric && v >= num;
  }
}

export function matchingFeatures(
  features: GeoJSON.Feature[],
  conditions: FeatureCondition[],
): GeoJSON.Feature[] {
  const typedConditions = conditions.filter(({ value }) => value.trim() !== '');
  if (typedConditions.length === 0) return features;
  return features.filter((feature) =>
    typedConditions.every((condition) => matchesCondition(feature.properties, condition)),
  );
}

export function completeFeatures(layer: AgentLayer): GeoJSON.FeatureCollection {
  return layer.sourceGeojson ?? layer.geojson;
}

export function shownFeatures(layer: AgentLayer): GeoJSON.FeatureCollection {
  const complete = completeFeatures(layer);
  if (!layer.filter) return complete;
  return { ...complete, features: matchingFeatures(complete.features, layer.filter) };
}
