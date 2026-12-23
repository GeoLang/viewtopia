import { useState } from 'react';
import { TextInput, ActionIcon, Loader, Popover } from '@mantine/core';
import { IconPlaneTilt } from '@tabler/icons-react';
import { notifications } from '@mantine/notifications';
import { useSpaceTimeStore } from '../features/spacetime/store';
import { geocode, type GeoHit } from '../services/geocode';
import { MAXIMUM_PLACE_CHOICES, PlaceChoices } from './PlaceChoices';

export function FlyToSearch() {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [choices, setChoices] = useState<GeoHit[]>([]);
  const flyTo = useSpaceTimeStore((s) => s.flyTo);

  const go = async () => {
    const q = query.trim();
    if (!q) return;

    // Direct "lat, lng" (or "lat lng") coordinates.
    const m = q.match(/^(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)$/);
    if (m) {
      const lat = parseFloat(m[1]);
      const lng = parseFloat(m[2]);
      if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        flyTo(lng, lat, 12);
        return;
      }
    }

    setLoading(true);
    try {
      const hits = await geocode(q, MAXIMUM_PLACE_CHOICES);
      if (hits.length === 0) {
        notifications.show({ title: 'Not found', message: `No place matching “${q}”`, color: 'yellow' });
      } else if (hits[0].matchType === 'exact') {
        flyTo(hits[0].lng, hits[0].lat, 12);
      } else {
        setChoices(hits);
      }
    } catch (err) {
      notifications.show({
        title: 'Geocoding failed',
        message: err instanceof Error ? err.message : 'Could not reach the geocoder.',
        color: 'red',
      });
    } finally {
      setLoading(false);
    }
  };

  const choose = (hit: GeoHit) => {
    setChoices([]);
    flyTo(hit.lng, hit.lat, 12);
  };

  return (
    <Popover
      width={280}
      position="bottom-start"
      shadow="md"
      trapFocus
      opened={choices.length > 0}
      onChange={(opened) => {
        if (!opened) setChoices([]);
      }}
    >
      <Popover.Target>
        <TextInput
          size="xs"
          w={140}
          aria-label="Fly to place"
          placeholder="Fly to place…"
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              go();
            }
          }}
          rightSection={
            loading ? (
              <Loader size={12} color="violet" />
            ) : (
              <ActionIcon size="sm" variant="subtle" color="gray" title="Fly to" aria-label="Fly to" onClick={go}>
                <IconPlaneTilt size={14} />
              </ActionIcon>
            )
          }
        />
      </Popover.Target>
      <Popover.Dropdown p="xs">
        <PlaceChoices places={choices} onChoose={choose} />
      </Popover.Dropdown>
    </Popover>
  );
}
