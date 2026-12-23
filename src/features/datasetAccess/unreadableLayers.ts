import { useOgcLayerStore } from '../../store/ogcLayers';
import { useDatasetRecords } from './useDatasetRecords';

// ptolemy answers the same 404 for a private dataset and a deleted one
export const NO_DATASET_ACCESS = 'You do not have access to this dataset, or it was deleted.';

export function useUnreadableLayerIds(): string[] {
  const layers = useOgcLayerStore((s) => s.layers);
  const { readable } = useDatasetRecords(layers.flatMap(({ datasetIds }) => datasetIds ?? []));
  if (!readable) return [];
  const readableIds = new Set(readable.map((dataset) => dataset.id));
  return layers.flatMap(({ id, datasetIds }) =>
    datasetIds?.some((datasetId) => !readableIds.has(datasetId)) ? [id] : [],
  );
}
