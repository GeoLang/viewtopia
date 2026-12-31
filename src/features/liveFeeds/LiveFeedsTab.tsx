import { useState } from 'react';
import { Button, Group, Select, Stack, Text, TextInput } from '@mantine/core';
import { HAS_SERVER } from '../../lib/deployment';
import type { ImportStatus } from '../../lib/importFiles';
import { addLiveFeed, type NewLiveFeed } from './addLiveFeed';
import { FEED_KINDS } from './feedStore';
import { feedFailure, type LiveFeedKind } from './liveFeed';

const KIND_CHOICES = Object.entries(FEED_KINDS).map(([value, { label }]) => ({ value, label }));

const EXAMPLES: NewLiveFeed[] = [
  {
    name: 'Buses and trains, Minneapolis',
    kind: 'gtfsRealtime',
    url: 'https://svc.metrotransit.org/mtgtfs/vehiclepositions.pb',
    attribution: 'Metro Transit',
  },
  {
    name: 'Buses and trams, Dijon',
    kind: 'gtfsRealtime',
    url: 'https://proxy.transport.data.gouv.fr/resource/divia-dijon-gtfs-rt-vehicle-position',
    attribution: 'Divia Mobilités, transport.data.gouv.fr',
  },
  // bustime.ttc.ca answers no browser on another site
  ...(HAS_SERVER
    ? [
        {
          name: 'Buses and streetcars, Toronto',
          kind: 'gtfsRealtime' as const,
          url: '/live-feeds/ttc/vehicles',
          attribution: 'Toronto Transit Commission',
        },
      ]
    : []),
  {
    name: 'Bicycle counts, Hamburg',
    kind: 'sensorThings',
    url: "https://iot.hamburg.de/v1.1/Things?$filter=Datastreams/ObservedProperty/name eq 'Anzahl Fahrräder je Zählstelle'",
    attribution: 'Freie und Hansestadt Hamburg',
  },
];

export function LiveFeedsTab() {
  const [kind, setKind] = useState<LiveFeedKind>('gtfsRealtime');
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [adding, setAdding] = useState<string | null>(null);
  const [status, setStatus] = useState<ImportStatus | null>(null);

  const add = async (feed: NewLiveFeed) => {
    setAdding(feed.name);
    setStatus(null);
    try {
      setStatus({ text: await addLiveFeed(feed), failed: false });
    } catch (failure) {
      setStatus({ text: `${feed.name}: ${feedFailure(failure)}`, failed: true });
    } finally {
      setAdding(null);
    }
  };

  return (
    <Stack gap="xs">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void add({ kind, url: url.trim(), name: name.trim() || FEED_KINDS[kind].label });
        }}
      >
        <Stack gap="xs">
          <Select
            size="xs"
            label="Kind of feed"
            allowDeselect={false}
            data={KIND_CHOICES}
            value={kind}
            onChange={(chosen) => chosen && setKind(chosen as LiveFeedKind)}
          />
          <TextInput
            size="xs"
            label="Address"
            description="Saved and shared with the map, with any key it has"
            placeholder={kind === 'gtfsRealtime' ? 'https://.../VehiclePositions.pb' : 'https://.../v1.1'}
            value={url}
            onChange={(event) => setUrl(event.currentTarget.value)}
          />
          <Group gap="xs" align="flex-end" wrap="nowrap">
            <TextInput
              flex={1}
              size="xs"
              label="Layer name"
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
            />
            <Button type="submit" size="xs" color="violet" loading={adding !== null} disabled={url.trim() === ''}>
              Add
            </Button>
          </Group>
        </Stack>
      </form>
      {status && (
        <Text size="xs" c={status.failed ? 'red' : 'green'} data-testid="live-feed-added">
          {status.text}
        </Text>
      )}
      <Text size="xs" c="dimmed">
        Vehicles are read every 15 seconds and sensors every minute, or less often when the server asks for it.
      </Text>
      <Text size="xs" fw={600}>
        Examples
      </Text>
      <Group gap="xs">
        {EXAMPLES.map((example) => (
          <Button
            key={example.name}
            size="compact-xs"
            variant="light"
            color="violet"
            disabled={adding !== null}
            onClick={() => void add(example)}
          >
            {example.name}
          </Button>
        ))}
      </Group>
    </Stack>
  );
}
