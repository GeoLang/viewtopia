import { downloaded, jsonBody, tiletopiaFetch, type DownloadedFile } from '../coordination/api';
import { sumOf, type Grouping, type GroupingQuantities } from '../elements/quantities';
import { combinedModelPath, readOfCombinedModel, type CombinedModel } from './combinedModelsApi';

export interface MeasuredModel {
  baseAssetId: string;
  name: string | null;
  quantities: GroupingQuantities | null;
  notMeasuredBecause: string | null;
}

function groupingRoute(groupingId: string): string {
  return `groupings/${encodeURIComponent(groupingId)}`;
}

function groupingPath(combinedId: string, groupingId: string): string {
  return `${combinedModelPath(combinedId)}/${groupingRoute(groupingId)}`;
}

export async function listCombinedGroupings(combined: CombinedModel): Promise<Grouping[]> {
  return (await readOfCombinedModel<{ items: Grouping[] }>(combined, 'groupings')).items;
}

export async function saveCombinedGrouping(combinedId: string, { id, name, groups }: Grouping): Promise<void> {
  await tiletopiaFetch(groupingPath(combinedId, id), jsonBody('PUT', { name, groups }));
}

export async function deleteCombinedGrouping(combinedId: string, groupingId: string): Promise<void> {
  await tiletopiaFetch(groupingPath(combinedId, groupingId), { method: 'DELETE' });
}

export async function readCombinedQuantities(combined: CombinedModel, groupingId: string): Promise<MeasuredModel[]> {
  const route = `${groupingRoute(groupingId)}/quantities`;
  return (await readOfCombinedModel<{ models: MeasuredModel[] }>(combined, route)).models;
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
