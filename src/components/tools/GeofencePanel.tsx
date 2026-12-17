import { useState } from 'react';
import {
  Text,
  Stack,
  Group,
  ActionIcon,
  Button,
  TextInput,
  NumberInput,
  ScrollArea,
  Badge,
  SegmentedControl,
} from '@mantine/core';
import { IconMapPins, IconPlus, IconTrash } from '@tabler/icons-react';
import { PanelCard, PanelHeader } from '../PanelCard';
import { useSpaceTimeStore } from '../../features/spacetime/store';
import type { Geofence } from '../../features/spacetime/types';
import { useDrawStore } from '../../store/draw';
import { randomUuid } from '../../lib/randomUuid';

export function GeofencePanel({ onClose }: { onClose: () => void }) {
  const { geofences, addGeofence, removeGeofence } = useSpaceTimeStore();
  const [name, setName] = useState('');
  const [type, setType] = useState<'circle' | 'polygon'>('circle');
  const [lat, setLat] = useState<number | string>('');
  const [lng, setLng] = useState<number | string>('');
  const [radius, setRadius] = useState<number | string>(500);

  const drawnFeatures = useDrawStore((state) => state.features);
  const polygon = drawnFeatures.filter((feature) => feature.type === 'Polygon').at(-1);

  // NumberInput gives an empty string for a blank field
  let shape: Pick<Geofence, 'center' | 'radius' | 'points'> | null = null;
  if (type === 'polygon') {
    if (polygon) shape = { points: polygon.coords };
  } else if (typeof lat === 'number' && typeof lng === 'number' && typeof radius === 'number') {
    shape = { center: [lng, lat], radius };
  }

  const handleAdd = () => {
    if (!name.trim() || !shape) return;
    addGeofence({ id: randomUuid(), name: name.trim(), type, active: true, ...shape });
    setName('');
    setLat('');
    setLng('');
  };

  return (
    <PanelCard width={300} maxHeight="calc(100vh - 120px)">
      <PanelHeader
        icon={<IconMapPins size={16} />}
        title="Geofences"
        onClose={onClose}
        badge={
          <Badge size="xs" variant="light" color="violet">
            {geofences.length}
          </Badge>
        }
      />

      <Stack gap="xs">
        <TextInput
          size="xs"
          placeholder="Fence name…"
          value={name}
          onChange={(e) => setName(e.currentTarget.value)}
        />

        <SegmentedControl
          size="xs"
          fullWidth
          value={type}
          onChange={(v) => setType(v as 'circle' | 'polygon')}
          data={[
            { value: 'circle', label: 'Circle' },
            { value: 'polygon', label: 'Polygon' },
          ]}
        />

        {type === 'circle' && (
          <>
            <Group gap="xs" grow>
              <NumberInput
                size="xs"
                label="Latitude"
                value={lat}
                onChange={setLat}
                min={-90}
                max={90}
                decimalScale={6}
              />
              <NumberInput
                size="xs"
                label="Longitude"
                value={lng}
                onChange={setLng}
                min={-180}
                max={180}
                decimalScale={6}
              />
            </Group>
            <NumberInput
              size="xs"
              label="Radius (meters)"
              value={radius}
              onChange={setRadius}
              min={10}
              max={100000}
            />
          </>
        )}

        {type === 'polygon' && (
          <Text size="xs" c="dimmed" ta="center">
            {polygon
              ? `The last drawn polygon, ${polygon.coords.length} points.`
              : 'Draw a polygon with the Draw tool first.'}
          </Text>
        )}

        <Button
          size="xs"
          color="violet"
          leftSection={<IconPlus size={12} />}
          onClick={handleAdd}
          disabled={!name.trim() || !shape}
        >
          Add Geofence
        </Button>
      </Stack>

      <ScrollArea flex={1} mt="xs">
        <Stack gap={4}>
          {geofences.length === 0 ? (
            <Text size="xs" c="dimmed" ta="center" py="md">
              No geofences defined
            </Text>
          ) : (
            geofences.map((f) => (
              <Group
                key={f.id}
                p="xs"
                style={{ background: 'var(--mantine-color-dark-6)', borderRadius: 4 }}
                justify="space-between"
                wrap="nowrap"
              >
                <Group gap="xs" wrap="nowrap">
                  <Badge size="xs" variant="light" color={f.active ? 'green' : 'gray'}>
                    {f.type}
                  </Badge>
                  <Text size="xs" c="white" lineClamp={1}>
                    {f.name}
                  </Text>
                </Group>
                <ActionIcon title="Delete geofence" aria-label="Delete geofence"
                  size="xs"
                  variant="subtle"
                  color="red"
                  onClick={() => removeGeofence(f.id)}
                >
                  <IconTrash size={10} />
                </ActionIcon>
              </Group>
            ))
          )}
        </Stack>
      </ScrollArea>
    </PanelCard>
  );
}
