import { ActionIcon } from '@mantine/core';
import { IconShare } from '@tabler/icons-react';
import { shareLayer } from '../../live/documentBridge';
import { useLiveStore } from '../../live/liveStore';

export function ShareLayerButton({ layerId, layerName }: { layerId: string; layerName: string }) {
  const unshared = useLiveStore((s) => s.role === 'edit' && s.unsharedLayerIds.has(layerId));

  if (!unshared) return null;

  return (
    <ActionIcon
      size="sm"
      variant="subtle"
      color="blue"
      title="Only you can see this layer. Share it to the live map"
      aria-label={`Share ${layerName} to the live map`}
      data-testid="layer-share"
      onClick={(e) => {
        e.stopPropagation();
        shareLayer(layerId);
      }}
    >
      <IconShare size={14} />
    </ActionIcon>
  );
}
