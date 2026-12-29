import { downloaded, jsonBody, tiletopiaFetch, tiletopiaJson, type DownloadedFile } from '../coordination/api';
import { sumOf, type Grouping, type GroupingQuantities } from '../elements/quantities';
import { combinedModelPath } from './combinedModelsApi';

export interface MeasuredModel {
  baseAssetId: string;
  name: string | null;
  quantities: GroupingQuantities | null;
  notMeasuredBecause: string | null;
}

function groupingPath(combinedId: string, groupingId: string): string {
  return `${combinedModelPath(combinedId)}/groupings/${encodeURIComponent(groupingId)}`;
}

export async function listCombinedGroupings(combinedId: string): Promise<Grouping[]> {
  return (await tiletopiaJson<{ items: Grouping[] }>(`${combinedModelPath(combinedId)}/groupings`)).items;
}

export async function saveCombinedGrouping(combinedId: string, { id, name, groups }: Grouping): Promise<void> {
  await tiletopiaFetch(groupingPath(combinedId, id), jsonBody('PUT', { name, groups }));
}

export async function deleteCombinedGrouping(combinedId: string, groupingId: string): Promise<void> {
  await tiletopiaFetch(groupingPath(combinedId, groupingId), { method: 'DELETE' });
}

export async function readCombinedQuantities(combinedId: string, groupingId: string): Promise<MeasuredModel[]> {
  return (await tiletopiaJson<{ models: MeasuredModel[] }>(`${groupingPath(combinedId, groupingId)}/quantities`)).models;
}

export function combinedQuantitiesCsvPath(combinedId: string, groupingId: string): string {
  return `${groupingPath(combinedId, groupingId)}/quantities.csv`;
}

export async function exportCombinedQuantitiesCsv(
  combined: { id: string; name: string },
  grouping: Grouping,
): Promise<DownloadedFile> {
  const response = await tiletopiaFetch(combinedQuantitiesCsvPath(combined.id, grouping.id));
  return downloaded(response, `${combined.name} ${grouping.name}.csv`);
}

export function quantitiesOfAll({ name, groups }: Grouping, measured: GroupingQuantities[]): GroupingQuantities {
  return {
    name,
    groups: groups.map((group, position) => ({
      name: group.name,
      ...sumOf(measured.map((quantities) => quantities.groups[position])),
    })),
    notGrouped: sumOf(measured.map(({ notGrouped }) => notGrouped)),
    hasCarbonFactors: measured.some(({ hasCarbonFactors }) => hasCarbonFactors),
  };
}
