import { Paper, Text } from '@mantine/core';
import { useAgentLayerStore } from '../../store/agentLayers';
import { useOgcLayerStore } from '../../store/ogcLayers';
import { usePaneHiddenLayerIds } from '../../store/splitView';
import { visibleAttributions } from './attributions';

interface DatasetAttributionsProps {
  paneIndex: number;
  drawsServices: boolean;
}

export function DatasetAttributions({ paneIndex, drawsServices }: DatasetAttributionsProps) {
  const layers = useAgentLayerStore((s) => s.layers);
  const services = useOgcLayerStore((s) => s.layers);
  const hiddenLayerIds = usePaneHiddenLayerIds(paneIndex);
  const drawn = layers.filter((layer) => !hiddenLayerIds.includes(layer.id));
  const attributions = visibleAttributions([...drawn, ...(drawsServices ? services : [])]);
  if (attributions.length === 0) return null;
  return (
    <Paper
      data-testid="dataset-attributions"
      px={6}
      py={2}
      style={{
        position: 'absolute',
        bottom: 56,
        left: 16,
        maxWidth: 'min(480px, 60%)',
        background: 'rgba(13, 17, 23, 0.7)',
        pointerEvents: 'none',
        zIndex: 180,
      }}
    >
      {attributions.map((attribution) => (
        <Text key={attribution} size="xs" c="dark.1" style={{ overflowWrap: 'anywhere' }}>
          {attribution}
        </Text>
      ))}
    </Paper>
  );
}
