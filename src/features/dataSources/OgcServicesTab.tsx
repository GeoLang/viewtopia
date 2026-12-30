import {
  Text,
  Stack,
  Group,
  ActionIcon,
  TextInput,
  Button,
  Select,
  Badge,
} from '@mantine/core';
import { IconX, IconPlus } from '@tabler/icons-react';
import { useState } from 'react';
import type { OGCLayer } from '../../store/ogcLayers';
import { LayerLoadError } from '../../components/layers/LayerLoadError';
import { ShareLayerButton } from '../../components/layers/ShareLayerButton';
import { NO_DATASET_ACCESS, useUnreadableLayerIds } from '../datasetAccess/unreadableLayers';
import { LiveLayerSelect } from './LiveLayerSelect';
import {
  addOgcService,
  SERVICE_TYPE_LABELS,
  type AddableServiceType,
} from './ogcService';

interface OgcServicesTabProps {
  layers: OGCLayer[];
  onRemove: (id: string) => void;
}

const WMTS_NOTE = 'WMTS: paste the RESTful tile template. KVP and GetCapabilities are not read yet.';

export function OgcServicesTab({ layers, onRemove }: OgcServicesTabProps) {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [type, setType] = useState<AddableServiceType>('wms');
  const [status, setStatus] = useState<{ text: string; failed: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const unreadableLayerIds = useUnreadableLayerIds();

  const handleAdd = async () => {
    const added = name.trim();
    if (!added || !url.trim()) return;
    setName('');
    setUrl('');
    // WFS and PMTiles are requests, not tile templates: they either answer or
    // they fail, and the panel is where that has to show
    setLoading(true);
    setStatus({ text: `Loading ${added}…`, failed: false });
    try {
      setStatus({ text: await addOgcService(added, url.trim(), type), failed: false });
    } catch (e) {
      setStatus({
        text: `${added}: ${e instanceof Error ? e.message : 'request failed'}`,
        failed: true,
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Stack gap="xs" mb="xs" p="xs" style={{ background: 'var(--mantine-color-dark-6)', borderRadius: 4 }}>
        <LiveLayerSelect />
        <TextInput
          size="xs"
          placeholder="Layer name"
          value={name}
          onChange={(e) => setName(e.currentTarget.value)}
        />
        <TextInput
          size="xs"
          placeholder="Service URL"
          value={url}
          onChange={(e) => setUrl(e.currentTarget.value)}
        />
        <Group gap="xs">
          <Select
            size="xs"
            flex={1}
            aria-label="Type"
            data={Object.entries(SERVICE_TYPE_LABELS).map(([value, label]) => ({ value, label }))}
            value={type}
            onChange={(v) => v && setType(v as AddableServiceType)}
          />
          <Button
            size="xs"
            color="violet"
            leftSection={<IconPlus size={12} />}
            onClick={handleAdd}
            loading={loading}
            disabled={!name.trim() || !url.trim()}
          >
            Add
          </Button>
        </Group>
        {type === 'wmts' && (
          <Text size="xs" c="dimmed" data-testid="ogc-wmts-note">
            {WMTS_NOTE}
          </Text>
        )}
        {type === 'pmtiles' && (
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
              <Stack gap={0}>
                <Text size="xs" c="white">
                  {layer.name}
                </Text>
                <Text size="xs" c="dimmed" lineClamp={1}>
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
