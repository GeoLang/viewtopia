import { useCallback, useMemo, useState } from 'react';
import { useAuthStore } from '../auth/store';
import { exportQuantitiesCsv, newestQuantitiesCsvPath } from '../coordination/api';
import { GroupedQuantities, useQuantitiesOf } from './GroupedQuantities';
import { ModelCarbonFactors } from './ModelCarbonFactors';
import { QuantitiesCsv } from './QuantitiesCsv';
import { QuantityTable } from './QuantityTable';
import { deleteGrouping, listGroupings, readQuantities, saveGrouping, type Grouping } from './quantities';

function QuantitiesOfModel({
  assetId,
  baseAssetId,
  grouping,
  onError,
}: {
  assetId: string;
  baseAssetId: string | null;
  grouping: Grouping;
  onError: (failure: unknown) => void;
}) {
  const signedIn = useAuthStore((s) => s.token !== null);
  const read = useCallback((groupingId: string) => readQuantities(assetId, groupingId), [assetId]);
  const quantities = useQuantitiesOf(read, grouping, onError);
  if (!quantities) return null;
  return (
    <>
      <QuantityTable quantities={quantities} />
      {signedIn && baseAssetId !== null && (
        <QuantitiesCsv
          path={newestQuantitiesCsvPath(baseAssetId, grouping.id)}
          readFile={() => exportQuantitiesCsv(assetId, grouping)}
          followedVersion="the newest version of the model"
          onError={onError}
        />
      )}
    </>
  );
}

export function ModelQuantities({
  assetId,
  canEdit,
  onError,
  clearError,
}: {
  assetId: string;
  canEdit: boolean;
  onError: (failure: unknown) => void;
  clearError: () => void;
}) {
  const [baseAssetId, setBaseAssetId] = useState<string | null>(null);
  const routes = useMemo(
    () => ({
      list: async () => {
        const { baseAssetId: sharedId, items } = await listGroupings(assetId);
        setBaseAssetId(sharedId);
        return items;
      },
      save: (grouping: Grouping) => saveGrouping(assetId, grouping),
      remove: (groupingId: string) => deleteGrouping(assetId, groupingId),
    }),
    [assetId],
  );

  return (
    <GroupedQuantities
      routes={routes}
      assetIds={[assetId]}
      canEdit={canEdit}
      emptyText={
        canEdit
          ? 'Group the elements of this model to see how many there are and their volume.'
          : 'No quantities are saved for this model.'
      }
      onError={onError}
      clearError={clearError}
    >
      {(chosen, readAgain) => (
        <>
          <QuantitiesOfModel assetId={assetId} baseAssetId={baseAssetId} grouping={chosen} onError={onError} />
          {canEdit && (
            <ModelCarbonFactors
              key={assetId}
              assetId={assetId}
              onSaved={readAgain}
              onError={onError}
              clearError={clearError}
            />
          )}
        </>
      )}
    </GroupedQuantities>
  );
}
