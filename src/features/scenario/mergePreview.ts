import {
  BRANCH_AUTHOR,
  fetchBranchFeatures,
  fetchBranchHead,
  geometryOf,
  requestOk,
} from '../../lib/branchFeatures';
import { addGeoJsonLayer, removeGeoJsonLayer } from '../../lib/mapLayers';

export type ConflictChoice = 'ours' | 'theirs' | 'auto_merge';

type Properties = Record<string, unknown>;

export interface MergeConflict {
  feature_id: string;
  conflict_type: 'delete_modify' | 'full_conflict' | 'geometry_conflict' | 'property_conflict';
  ours_geometry: GeoJSON.Geometry | null;
  theirs_geometry: GeoJSON.Geometry | null;
  base_geometry: GeoJSON.Geometry | null;
  /** null for a side that deleted the feature */
  ours_properties: Properties | null;
  theirs_properties: Properties | null;
  base_properties: Properties | null;
}

type ChangeKind = 'added' | 'changed' | 'deleted';

interface ScenarioChange {
  featureId: string;
  kind: ChangeKind;
  geometry: GeoJSON.Geometry | null;
}

export interface MergePreview {
  baseBranchId: string;
  scenarioBranchId: string;
  baseHead: string;
  scenarioHead: string;
  counts: Record<ChangeKind, number>;
  conflicts: MergeConflict[];
}

interface DiffOperation {
  feature_id: string;
  geometry_wkb?: number[] | null;
}

const KIND_OF_OPERATION: Record<string, ChangeKind> = {
  Insert: 'added',
  Update: 'changed',
  Delete: 'deleted',
};

async function scenarioChanges(baseHead: string, scenarioHead: string): Promise<ScenarioChange[]> {
  const response = await requestOk(`/diff/${baseHead}/${scenarioHead}`);
  const { operations } = (await response.json()) as {
    operations: Record<string, DiffOperation>[];
  };
  return operations.flatMap((operation) =>
    Object.entries(operation).map(([name, { feature_id: featureId, geometry_wkb: wkb }]) => ({
      featureId,
      kind: KIND_OF_OPERATION[name],
      geometry: geometryOf(wkb ?? undefined),
    })),
  );
}

const PREVIEW_LAYER_PREFIX = 'scenario-merge-';

function previewLayerId(scenarioBranchId: string): string {
  return `${PREVIEW_LAYER_PREFIX}${scenarioBranchId}`;
}

export const PREVIEW_COLORS = {
  added: '#51cf66',
  changed: '#4dabf7',
  deleted: '#868e96',
  base: '#fcc419',
  scenario: '#f06595',
};

function previewFeature(
  geometry: GeoJSON.Geometry | null,
  change: keyof typeof PREVIEW_COLORS,
  featureId: string,
): GeoJSON.Feature[] {
  if (!geometry) return [];
  const color = PREVIEW_COLORS[change];
  return [
    {
      type: 'Feature',
      geometry,
      properties: { change, feature: featureId, stroke: color, fill: color, 'marker-color': color },
    },
  ];
}

export async function previewMerge(
  baseBranchId: string,
  scenarioBranchId: string,
): Promise<MergePreview> {
  const [baseHead, scenarioHead] = await Promise.all([
    fetchBranchHead(baseBranchId),
    fetchBranchHead(scenarioBranchId),
  ]);
  const changes = await scenarioChanges(baseHead, scenarioHead);
  const response = await requestOk(
    `/branches/${baseBranchId}/merge/${scenarioBranchId}/preview`,
  );
  const { conflicts } = (await response.json()) as { conflicts: MergeConflict[] };

  const deleted = new Set(
    changes.filter(({ kind }) => kind === 'deleted').map(({ featureId }) => featureId),
  );
  const stillInBase =
    deleted.size > 0
      ? (await fetchBranchFeatures(baseBranchId)).features.filter(({ id }) => deleted.has(id))
      : [];

  const conflicting = new Set(conflicts.map((conflict) => conflict.feature_id));
  const drawn = [
    ...stillInBase.flatMap(({ id, geometry }) => previewFeature(geometry, 'deleted', id)),
    ...changes
      .filter(({ featureId }) => !conflicting.has(featureId))
      .flatMap(({ geometry, kind, featureId }) => previewFeature(geometry, kind, featureId)),
    ...conflicts.flatMap((conflict) => [
      ...previewFeature(conflict.ours_geometry, 'base', conflict.feature_id),
      ...previewFeature(conflict.theirs_geometry, 'scenario', conflict.feature_id),
    ]),
  ];
  if (drawn.length > 0) {
    addGeoJsonLayer(
      previewLayerId(scenarioBranchId),
      { type: 'FeatureCollection', features: drawn },
      { name: 'Merge preview', opacity: 0.5, lineWidth: 3, filled: true, stroked: true },
    );
  }

  const count = (kind: ChangeKind) => changes.filter((change) => change.kind === kind).length;
  return {
    baseBranchId,
    scenarioBranchId,
    baseHead,
    scenarioHead,
    counts: { added: count('added'), changed: count('changed'), deleted: count('deleted') },
    conflicts,
  };
}

export function clearMergePreview(scenarioBranchId: string): void {
  removeGeoJsonLayer(previewLayerId(scenarioBranchId));
}

async function refuseIfMoved(preview: MergePreview): Promise<void> {
  const [baseHead, scenarioHead] = await Promise.all([
    fetchBranchHead(preview.baseBranchId),
    fetchBranchHead(preview.scenarioBranchId),
  ]);
  if (baseHead !== preview.baseHead || scenarioHead !== preview.scenarioHead) {
    throw new Error('One of the branches changed since the preview. Preview the merge again.');
  }
}

export async function mergeScenario(
  preview: MergePreview,
  choices: Map<string, ConflictChoice>,
): Promise<void> {
  const undecided = preview.conflicts.filter(({ feature_id: id }) => !choices.has(id)).length;
  if (undecided > 0) throw new Error(`${undecided} features still need a choice.`);
  await refuseIfMoved(preview);
  const path = `/branches/${preview.baseBranchId}/merge/${preview.scenarioBranchId}`;
  if (preview.conflicts.length === 0) {
    const response = await requestOk(path, { method: 'POST', body: '{}' });
    const { status } = (await response.json()) as { status: 'success' | 'conflicts' };
    if (status === 'conflicts') {
      throw new Error('One of the branches changed since the preview. Preview the merge again.');
    }
    return;
  }
  const response = await requestOk(`${path}/resolve`, {
    method: 'POST',
    body: JSON.stringify({
      author: BRANCH_AUTHOR,
      resolutions: preview.conflicts.map(({ feature_id }) => ({
        feature_id,
        strategy: choices.get(feature_id),
      })),
    }),
  });
  // ptolemy answers 200 for a conflict that got no resolution
  const { success, error } = (await response.json()) as { success: boolean; error?: string };
  if (!success) throw new Error(error);
}

export interface ConflictingValue {
  name: string;
  base: string;
  scenario: string;
}

export function conflictingValues({
  ours_properties: ours,
  theirs_properties: theirs,
}: MergeConflict): ConflictingValue[] {
  if (!ours || !theirs) return [];
  const text = (value: unknown) => (value === undefined ? 'no value' : JSON.stringify(value));
  return [...new Set([...Object.keys(ours), ...Object.keys(theirs)])]
    .map((name) => ({ name, base: text(ours[name]), scenario: text(theirs[name]) }))
    .filter(({ base, scenario }) => base !== scenario);
}
