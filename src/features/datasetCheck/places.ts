import type { BranchFeature } from '../../lib/branchFeatures';
import { overlapsOf } from '../../toolbox/engine';
import type { Violation } from './datasetChecks';

export interface Place {
  id: string;
  label: string;
  message: string;
  /** null for a feature the editor has not loaded */
  geometry: GeoJSON.Geometry | null;
}

export interface Findings {
  title: string;
  places: Place[];
}

export function featureLabel(feature: BranchFeature): string {
  const named = feature.properties.name ?? feature.properties.apn ?? feature.properties.address;
  return typeof named === 'string' && named ? named : feature.id.slice(0, 8);
}

// ptolemy writes the place of a gap or a line end into the message as WKT in EPSG:4326
const POINT = / at POINT\((-?[\d.e-]+) (-?[\d.e-]+)\)/;
const OVERLAP = /^overlaps feature ([0-9a-f-]{36})$/;

function pointIn(message: string): GeoJSON.Point | null {
  const found = POINT.exec(message);
  return found && { type: 'Point', coordinates: [Number(found[1]), Number(found[2])] };
}

export async function placesOf(
  violations: Violation[],
  features: BranchFeature[],
): Promise<Place[]> {
  const byId = new Map(features.map((feature) => [feature.id, feature]));
  const labelOf = (id: string) => {
    const feature = byId.get(id);
    return feature ? featureLabel(feature) : id.slice(0, 8);
  };

  const pairs = new Map<string, [string, string]>();
  const places: Place[] = [];
  violations.forEach(({ feature_id: id, message }, index) => {
    const other = OVERLAP.exec(message)?.[1];
    if (other) {
      const pair: [string, string] = id < other ? [id, other] : [other, id];
      pairs.set(pair.join(), pair);
      return;
    }
    places.push({
      id: `${id}-${index}`,
      label: labelOf(id),
      message: message.replace(POINT, ''),
      geometry: pointIn(message) ?? byId.get(id)?.geometry ?? null,
    });
  });

  const drawable = [...pairs.values()].map(([first, second]) => ({
    first: byId.get(first)?.geometry ?? null,
    second: byId.get(second)?.geometry ?? null,
  }));
  const overlaps = drawable.length > 0 ? await overlapsOf(drawable) : [];
  [...pairs].forEach(([id, [first, second]], index) => {
    places.push({
      id,
      label: labelOf(first),
      message: `overlaps ${labelOf(second)}`,
      geometry: overlaps[index],
    });
  });
  return places;
}

export function placesCollection(findings: Findings[]): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: findings.flatMap(({ title, places }) =>
      places.flatMap(({ label, message, geometry }) =>
        geometry
          ? [
              {
                type: 'Feature' as const,
                geometry,
                properties: { check: title, feature: label, problem: message },
              },
            ]
          : [],
      ),
    ),
  };
}
