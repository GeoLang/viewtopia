import { useCallback, useMemo } from 'react';
import { Table, Text } from '@mantine/core';
import { GroupedQuantities, useQuantitiesOf } from '../elements/GroupedQuantities';
import { QuantitiesCsv } from '../elements/QuantitiesCsv';
import { QuantityRow, QuantityTable } from '../elements/QuantityTable';
import { totalOf, type Grouping } from '../elements/quantities';
import type { CombinedModel } from './combinedModelsApi';
import {
  combinedQuantitiesCsvPath,
  deleteCombinedGrouping,
  exportCombinedQuantitiesCsv,
  listCombinedGroupings,
  quantitiesOfAll,
  readCombinedQuantities,
  saveCombinedGrouping,
} from './combinedQuantitiesApi';

function QuantitiesOfAllModels({
  combined,
  grouping,
  onError,
}: {
  combined: CombinedModel;
  grouping: Grouping;
  onError: (failure: unknown) => void;
}) {
  const read = useCallback((groupingId: string) => readCombinedQuantities(combined, groupingId), [combined]);
  const models = useQuantitiesOf(read, grouping, onError);
  if (!models) return null;
  const measured = models.flatMap(({ baseAssetId, name, quantities }) =>
    quantities ? [{ baseAssetId, name: name ?? baseAssetId, quantities }] : [],
  );
  const all = quantitiesOfAll(grouping, measured.map(({ quantities }) => quantities));
  return (
    <>
      <QuantityTable quantities={all} />
      <Table fz="xs" verticalSpacing={2} data-testid="quantities-by-model">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Model</Table.Th>
            <Table.Th ta="right">Elements</Table.Th>
            <Table.Th ta="right">Volume, m³</Table.Th>
            {all.hasCarbonFactors && <Table.Th ta="right">Carbon, kg CO₂e</Table.Th>}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {measured.map(({ baseAssetId, name, quantities }) => (
            <QuantityRow
              key={baseAssetId}
              name={name}
              quantities={totalOf(quantities)}
              showCarbon={all.hasCarbonFactors}
            />
          ))}
        </Table.Tbody>
      </Table>
      {models.map(
        ({ baseAssetId, name, notMeasuredBecause }) =>
          notMeasuredBecause !== null && (
            <Text key={baseAssetId} size="xs" c="yellow" data-testid="model-not-measured">
              {name ?? 'A model'} is left out: {notMeasuredBecause}.
            </Text>
          ),
      )}
      {!combined.isShared && (
        <>
          <QuantitiesCsv
            path={combinedQuantitiesCsvPath(combined.id, grouping.id)}
            readFile={() => exportCombinedQuantitiesCsv(combined, grouping)}
            followedVersion="the newest version of every model"
            onError={onError}
          />
          <Text size="xs" c="dimmed">
            Carbon factors are uploaded in the Quantities tab of each model.
          </Text>
        </>
      )}
    </>
  );
}

export function CombinedQuantities({
  combined,
  canEdit,
  onError,
  clearError,
}: {
  combined: CombinedModel;
  canEdit: boolean;
  onError: (failure: unknown) => void;
  clearError: () => void;
}) {
  const routes = useMemo(
    () => ({
      list: () => listCombinedGroupings(combined),
      save: (grouping: Grouping) => saveCombinedGrouping(combined.id, grouping),
      remove: (groupingId: string) => deleteCombinedGrouping(combined.id, groupingId),
    }),
    [combined],
  );
  return (
    <GroupedQuantities
      routes={routes}
      assetIds={combined.models.flatMap(({ newest }) => newest?.id ?? [])}
      canEdit={canEdit}
      emptyText={
        canEdit
          ? 'Group the elements of all models to see how many there are and their volume.'
          : 'No quantities are saved for this combined model.'
      }
      onError={onError}
      clearError={clearError}
    >
      {(chosen) => <QuantitiesOfAllModels combined={combined} grouping={chosen} onError={onError} />}
    </GroupedQuantities>
  );
}
