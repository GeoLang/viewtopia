import { Group, Stack, Text } from '@mantine/core';
import { distanceBetween, lengthText } from './lengths';
import { classNamed } from './scanColors';
import type { PointReadout } from './worker';

export const POINT_HINT = 'Click a point of the scan.';

function Row({ label, value }: { label: string; value: string }) {
  return (
    <Group justify="space-between" gap="md" wrap="nowrap">
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text size="xs" ff="monospace">
        {value}
      </Text>
    </Group>
  );
}

export function PointDetails({ point, unit }: { point: PointReadout; unit: string }) {
  const [x, y, height] = point.position;
  return (
    <Stack gap={2} data-testid="scan-point">
      <Row label="Height" value={`${height.toFixed(2)} ${unit}`} />
      <Row label="X" value={x.toFixed(2)} />
      <Row label="Y" value={y.toFixed(2)} />
      <Row label="Class" value={classNamed(point.classification)} />
      <Row label="Intensity" value={String(point.intensity)} />
    </Stack>
  );
}

export function DistanceDetails({
  from,
  to,
  scale,
}: {
  from: PointReadout;
  to: PointReadout;
  scale: number;
}) {
  const { straight, horizontal, vertical } = distanceBetween(from.metres, to.metres);
  return (
    <Stack gap={2} data-testid="scan-distance">
      <Row label="Distance" value={lengthText(straight * scale)} />
      <Row label="Horizontal" value={lengthText(horizontal * scale)} />
      <Row label="Vertical" value={lengthText(vertical * scale)} />
    </Stack>
  );
}
