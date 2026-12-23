import { Alert, Text } from '@mantine/core';
import type { DatasetRecord } from '../../lib/branchFeatures';
import { useLiveStore } from '../../live/liveStore';
import { useAgentLayerStore } from '../../store/agentLayers';
import { useOgcLayerStore } from '../../store/ogcLayers';
import { useDatasetRecords } from './useDatasetRecords';

interface SharedLayer {
  id: string;
  name: string;
  datasetIds?: string[];
  hasCopiedFeatures: boolean;
}

function isPublic(dataset: DatasetRecord): boolean {
  return dataset.visibility === 'public';
}

export function LiveMapDataWarning() {
  const entries = useLiveStore((s) => s.document.layers);
  const layers = Object.values(entries).map((entry) => ({
    id: entry.layerId,
    name: entry.name,
    datasetIds: entry.datasetIds,
    hasCopiedFeatures: entry.source?.kind !== 'service',
  }));
  return <PrivateDataWarning layers={layers} everyoneCanRead={isPublic} />;
}

export function ProjectMapDataWarning({ projectId }: { projectId: string }) {
  const copied = useAgentLayerStore((s) => s.layers);
  const tiled = useOgcLayerStore((s) => s.layers);
  const layers = [
    ...copied.map((layer) => ({ ...layer, hasCopiedFeatures: true })),
    ...tiled.map((layer) => ({ ...layer, hasCopiedFeatures: false })),
  ];
  return (
    <PrivateDataWarning
      layers={layers}
      everyoneCanRead={(dataset) => isPublic(dataset) || dataset.project_id === projectId}
    />
  );
}

function PrivateDataWarning({
  layers,
  everyoneCanRead,
}: {
  layers: SharedLayer[];
  everyoneCanRead: (dataset: DatasetRecord) => boolean;
}) {
  const { readable, failed } = useDatasetRecords(layers.flatMap(({ datasetIds }) => datasetIds ?? []));
  if (failed) {
    return (
      <Text size="xs" c="orange" data-testid="private-data-unchecked">
        Could not check which layers use private datasets.
      </Text>
    );
  }
  if (!readable) return null;

  const openIds = new Set(readable.filter(everyoneCanRead).map((dataset) => dataset.id));
  const restricted = layers.filter(({ datasetIds }) => datasetIds?.some((id) => !openIds.has(id)));
  if (restricted.length === 0) return null;
  const hidden = restricted.filter((layer) => !layer.hasCopiedFeatures);
  const exposed = restricted.filter((layer) => layer.hasCopiedFeatures);

  return (
    <Alert color="orange" title="This map uses private datasets" data-testid="private-data-warning">
      {hidden.length > 0 && (
        <Text size="xs" data-testid="layers-guests-cannot-read">
          These layers are empty for anyone without access to their dataset: {namesOf(hidden)}.
        </Text>
      )}
      {exposed.length > 0 && (
        <Text size="xs" data-testid="layers-with-copied-features">
          The features of these layers are copied into the map, so anyone you share it with can read
          them: {namesOf(exposed)}.
        </Text>
      )}
    </Alert>
  );
}

function namesOf(layers: SharedLayer[]): string {
  return layers.map((layer) => layer.name).join(', ');
}
