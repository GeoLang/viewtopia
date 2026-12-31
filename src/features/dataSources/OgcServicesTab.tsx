import { Text, Stack, Group, ActionIcon, Badge } from '@mantine/core';
import { IconX } from '@tabler/icons-react';
import type { OGCLayer } from '../../store/ogcLayers';
import { LayerLoadError } from '../../components/layers/LayerLoadError';
import { ShareLayerButton } from '../../components/layers/ShareLayerButton';
import { NO_DATASET_ACCESS, useUnreadableLayerIds } from '../datasetAccess/unreadableLayers';
import { HAS_SERVER } from '../../lib/deployment';
import type { ServiceToOpen } from '../openData/openData';
import { LiveLayerSelect } from './LiveLayerSelect';
import { addOgcService } from './ogcService';
import { ServiceAddressForm } from './ServiceAddressForm';

interface OgcServicesTabProps {
  layers: OGCLayer[];
  onRemove: (id: string) => void;
  serviceToOpen?: ServiceToOpen;
}

export function OgcServicesTab({ layers, onRemove, serviceToOpen }: OgcServicesTabProps) {
  const unreadableLayerIds = useUnreadableLayerIds();

  return (
    <>
      <Stack gap="xs" mb="xs" p="xs" style={{ background: 'var(--mantine-color-dark-6)', borderRadius: 4 }}>
        {HAS_SERVER && <LiveLayerSelect />}
        <ServiceAddressForm
          serviceToOpen={serviceToOpen}
          addAddress={addOgcService}
          addRow={(row, credit) => row.addToMap(credit)}
        />
      </Stack>

      <Stack gap={4}>
        {layers.length === 0 ? (
          <Text c="dimmed" size="xs" ta="center" py="md">
            No OGC layers added
          </Text>
        ) : (
          layers.map((layer) => (
            <Group
              key={layer.id}
              justify="space-between"
              p="xs"
              style={{ background: 'var(--mantine-color-dark-6)', borderRadius: 4 }}
            >
              <Stack gap={0} maw="100%">
                <Text size="xs" c="white">
                  {layer.name}
                </Text>
                <Text size="xs" c="dimmed" truncate title={layer.url}>
                  {layer.url}
                </Text>
                {unreadableLayerIds.includes(layer.id) && (
                  <Text size="xs" c="red" data-testid="layer-no-access">
                    {NO_DATASET_ACCESS}
                  </Text>
                )}
              </Stack>
              <Group gap={4}>
                <LayerLoadError layerId={layer.id} layerName={layer.name} />
                <ShareLayerButton layerId={layer.id} layerName={layer.name} />
                <Badge size="xs" variant="light">
                  {layer.type.toUpperCase()}
                </Badge>
                <ActionIcon title="Remove layer" aria-label="Remove layer"
                  size="xs"
                  variant="subtle"
                  color="red"
                  onClick={() => onRemove(layer.id)}
                >
                  <IconX size={10} />
                </ActionIcon>
              </Group>
            </Group>
          ))
        )}
      </Stack>
    </>
  );
}
