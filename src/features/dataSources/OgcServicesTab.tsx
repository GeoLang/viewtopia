import { Text, Stack, Group, ActionIcon, TextInput, Button, Badge } from '@mantine/core';
import { IconX, IconPlus, IconSearch } from '@tabler/icons-react';
import { useEffect, useEffectEvent, useState } from 'react';
import type { OGCLayer } from '../../store/ogcLayers';
import { LayerLoadError } from '../../components/layers/LayerLoadError';
import { ShareLayerButton } from '../../components/layers/ShareLayerButton';
import { NO_DATASET_ACCESS, useUnreadableLayerIds } from '../datasetAccess/unreadableLayers';
import type { ServiceToOpen } from '../openData/openData';
import { LiveLayerSelect } from './LiveLayerSelect';
import { addOgcService, SERVICE_TYPE_LABELS } from './ogcService';
import { ServiceLayerList } from './ServiceLayerList';
import { drawnDirectlyAs, listService, withScheme, type ServiceListing } from './serviceListing';

interface OgcServicesTabProps {
  layers: OGCLayer[];
  onRemove: (id: string) => void;
  serviceToOpen?: ServiceToOpen;
}

interface OpenedService extends ServiceListing {
  address: string;
}

function failureText(failure: unknown): string {
  // fetch throws a TypeError without a reason when a server is missing or does not allow other sites
  if (failure instanceof TypeError) {
    return 'No answer. The address is wrong, or the server does not let other websites read it.';
  }
  return failure instanceof Error ? failure.message : String(failure);
}

export function OgcServicesTab({ layers, onRemove, serviceToOpen }: OgcServicesTabProps) {
  const [name, setName] = useState('');
  const [url, setUrl] = useState(serviceToOpen?.address ?? '');
  const [credit, setCredit] = useState(serviceToOpen?.credit);
  const [status, setStatus] = useState<{ text: string; failed: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  // the services and folders opened on the way, the last one is on screen
  const [opened, setOpened] = useState<OpenedService[]>([]);
  const unreadableLayerIds = useUnreadableLayerIds();
  const address = withScheme(url);
  const directType = drawnDirectlyAs(address);
  const shown = opened.at(-1);

  const run = async (label: string, task: () => Promise<string | null>) => {
    setLoading(true);
    setStatus({ text: `Loading ${label}…`, failed: false });
    try {
      const text = await task();
      setStatus(text === null ? null : { text, failed: false });
    } catch (failure) {
      setStatus({ text: `${label}: ${failureText(failure)}`, failed: true });
    } finally {
      setLoading(false);
    }
  };

  const open = (service: string, earlier: OpenedService[]) =>
    run(service, async () => {
      const listing = await listService(service);
      setOpened([...earlier, { ...listing, address: service }]);
      return null;
    });

  const openFirst = useEffectEvent(() => {
    if (serviceToOpen) void open(serviceToOpen.address, []);
  });
  useEffect(() => openFirst(), []);

  const submit = () => {
    setCredit(undefined);
    if (directType === null) {
      setOpened([]);
      return open(address, []);
    }
    const added = name.trim();
    setName('');
    setUrl('');
    return run(added, () => addOgcService(added, address, directType));
  };

  return (
    <>
      <Stack gap="xs" mb="xs" p="xs" style={{ background: 'var(--mantine-color-dark-6)', borderRadius: 4 }}>
        <LiveLayerSelect />
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <Stack gap="xs">
            <Group gap="xs" align="flex-end" wrap="nowrap">
              <TextInput
                flex={1}
                size="xs"
                label="Address of a map service"
                description="WMS, WFS, WMTS or ArcGIS Server, or a tile address with {z}/{x}/{y}"
                placeholder="Service URL"
                value={url}
                onChange={(event) => setUrl(event.currentTarget.value)}
              />
              {directType === null && (
                <Button
                  type="submit"
                  size="xs"
                  color="violet"
                  leftSection={<IconSearch size={12} />}
                  loading={loading}
                  disabled={address === ''}
                >
                  Show layers
                </Button>
              )}
            </Group>
            {directType && (
              <Group gap="xs" wrap="nowrap">
                <Badge size="sm" variant="light" style={{ flexShrink: 0 }}>
                  {SERVICE_TYPE_LABELS[directType]}
                </Badge>
                <TextInput
                  flex={1}
                  size="xs"
                  aria-label="Layer name"
                  placeholder="Layer name"
                  value={name}
                  onChange={(event) => setName(event.currentTarget.value)}
                />
                <Button
                  type="submit"
                  size="xs"
                  color="violet"
                  leftSection={<IconPlus size={12} />}
                  loading={loading}
                  disabled={name.trim() === ''}
                >
                  Add
                </Button>
              </Group>
            )}
          </Stack>
        </form>
        {directType === 'pmtiles' && (
          <Text size="xs" c="dimmed" data-testid="ogc-pmtiles-note">
            PMTiles: drawn by the MapLibre renderer only. A .pmtiles file can also
            be dropped straight onto the map.
          </Text>
        )}
        {status && (
          <Text size="xs" c={status.failed ? 'red' : 'dimmed'} data-testid="ogc-status">
            {status.text}
          </Text>
        )}
        {shown && credit && (
          <Text size="xs" c="dimmed">
            Choose the layer of the dataset in the list.
          </Text>
        )}
        {shown && (
          <ServiceLayerList
            key={shown.address}
            listing={shown}
            isBusy={loading}
            onAdd={(title, addToMap) => void run(title, () => addToMap(credit))}
            onOpen={(service) => void open(service, opened)}
            onBack={opened.length > 1 ? () => setOpened(opened.slice(0, -1)) : undefined}
            onClose={() => setOpened([])}
          />
        )}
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
