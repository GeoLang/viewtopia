import { Badge, Group, Stack, Text } from '@mantine/core';
import type { AgentLayer } from '../../store/agentLayers';
import { FEED_KINDS, isLive, useFeedStore, type FeedRecord } from './feedStore';
import { feedKey, type LiveFeedKind } from './liveFeed';

function drawnCount(record: FeedRecord, noun: string): string {
  const { reading } = record;
  if (!reading) return '';
  const { features, oldCount } = reading.at(Date.now());
  const drawn = features.length.toLocaleString();
  return reading.total > features.length + (noun === 'vehicles' ? oldCount : 0)
    ? `${drawn} of ${reading.total.toLocaleString()} ${noun} drawn`
    : `${drawn} ${features.length === 1 ? noun.slice(0, -1) : noun}`;
}

function oldNotice(oldCount: number, kind: LiveFeedKind): string | null {
  if (oldCount === 0) return null;
  const count = oldCount.toLocaleString();
  return kind === 'gtfsRealtime'
    ? `${count} left out, their positions are over 5 minutes old`
    : `${count} in grey, without a reading in the last 24 hours`;
}

export function LiveFeedStatus({ layer }: { layer: AgentLayer }) {
  const feed = layer.liveFeed;
  const record = useFeedStore((records) => (feed ? records[feedKey(feed)] : undefined));
  if (!feed) return null;
  if (layer.visible === false) {
    return (
      <Text size="xs" c="dimmed" data-testid="live-feed-status">
        Not read while the layer is hidden
      </Text>
    );
  }
  const live = record !== undefined && isLive(record);
  const reading = record?.reading;
  const notice = reading ? oldNotice(reading.at(Date.now()).oldCount, feed.kind) : null;
  const badge = live ? { color: 'green', text: 'live' } : reading ? { color: 'yellow', text: 'not live' } : null;
  return (
    <Stack gap={0} data-testid="live-feed-status">
      <Group gap={6} wrap="nowrap">
        {badge && (
          <Badge size="xs" variant="light" color={badge.color} style={{ flexShrink: 0 }}>
            {badge.text}
          </Badge>
        )}
        <Text size="xs" c="dimmed">
          {record && reading ? drawnCount(record, FEED_KINDS[feed.kind].noun) : !record?.problem && 'Reading the feed'}
          {reading?.newestTime && `, newest ${new Date(reading.newestTime).toLocaleString()}`}
        </Text>
      </Group>
      {notice && (
        <Text size="xs" c="dimmed">
          {notice}
        </Text>
      )}
      {record?.problem && (
        <Text size="xs" c="red">
          {record.problem}
        </Text>
      )}
    </Stack>
  );
}
