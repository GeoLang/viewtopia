/**
 * Drawing one ptolemy branch as a map layer, at its head or at a past moment.
 * The Scenario panel draws two of these side by side and the chat draws one.
 */

import {
  BRANCH_TRUNCATED_NOTE,
  MAX_BRANCH_FEATURES,
  branchFeatureCollection,
  branchLayerId,
  fetchBranchDataset,
  fetchBranchFeatureCount,
  fetchBranchFeatures,
  fetchBranchFeaturesAt,
  type NamedRecord,
} from '../../lib/branchFeatures';
import { addGeoJsonLayer } from '../../lib/mapLayers';
import type { LayerOptions } from '../../plugins/sdk';
import { useAgentLayerStore } from '../../store/agentLayers';
import { BRANCH_LAYER_MINIMUM_ZOOM, useOgcLayerStore } from '../../store/ogcLayers';

export const BRANCH_STYLE: LayerOptions = {
  color: '#4dabf7',
  opacity: 0.4,
  lineWidth: 2,
  filled: true,
  stroked: true,
};

/** The second branch of a comparison, so the two sides read apart. */
export const SCENARIO_BRANCH_STYLE: LayerOptions = { ...BRANCH_STYLE, color: '#f06595' };

export interface DrawnBranch {
  featureCount: number;
  isTruncated: boolean;
}

/**
 * Draw a branch's features as a layer, at the RFC 3339 moment or at the head
 * when `at` is null.
 */
export async function drawBranchLayer(
  branchId: string,
  at: string | null,
  style: LayerOptions = BRANCH_STYLE,
): Promise<DrawnBranch> {
  const source = await fetchBranchDataset(branchId);
  const { features, isTruncated } = at
    ? await fetchBranchFeaturesAt(branchId, at)
    : await fetchBranchFeatures(branchId);
  const collection = branchFeatureCollection(features);
  addGeoJsonLayer(branchLayerId(branchId), collection, { ...style, ...source });
  return { featureCount: collection.features.length, isTruncated };
}

export async function refreshDrawnBranch(branchId: string): Promise<void> {
  const layerId = branchLayerId(branchId);
  if (!useAgentLayerStore.getState().layers.some(({ id }) => id === layerId)) return;
  const { features } = await fetchBranchFeatures(branchId);
  useAgentLayerStore.getState().setLayerFeatures(layerId, branchFeatureCollection(features));
}

export const BRANCH_TILES_NOTE =
  `They appear from zoom ${BRANCH_LAYER_MINIMUM_ZOOM}, in the MapLibre renderer only.`;

export async function drawBranchTiles(name: string, branchId: string): Promise<void> {
  const source = await fetchBranchDataset(branchId);
  useOgcLayerStore.getState().addBranchLayer(name, branchId, source);
}

export interface DrawnDataset extends DrawnBranch {
  isTiled: boolean;
}

export function drawnDatasetText({ featureCount, isTiled, isTruncated }: DrawnDataset): string {
  const added = `Added ${featureCount.toLocaleString('en')} features.`;
  return [added, ...(isTiled ? [BRANCH_TILES_NOTE] : []), ...(isTruncated ? [BRANCH_TRUNCATED_NOTE] : [])].join(' ');
}

export async function drawDatasetBranch(
  dataset: NamedRecord,
  branchId: string,
  at: string | null,
): Promise<DrawnDataset> {
  if (!at) {
    const featureCount = await fetchBranchFeatureCount(branchId);
    if (featureCount > MAX_BRANCH_FEATURES) {
      await drawBranchTiles(dataset.name, branchId);
      return { featureCount, isTruncated: false, isTiled: true };
    }
  }
  const drawn = await drawBranchLayer(branchId, at, { ...BRANCH_STYLE, name: dataset.name });
  return { ...drawn, isTiled: false };
}
