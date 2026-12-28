import { Group, Text } from '@mantine/core';
import type { LegendEntry } from './symbology';

const SWATCH = 14;

/** A class that sizes its points shows the size, so the legend reads as the map does. */
export function swatchStyle(entry: LegendEntry) {
  const side = entry.radius === undefined ? SWATCH : entry.radius * 2;
  return {
    background: entry.color,
    width: side,
    height: side,
    borderRadius: entry.radius === undefined ? 3 : '50%',
    flexShrink: 0,
  };
}

export function LegendRow({ entry }: { entry: LegendEntry }) {
  return (
    <Group gap={6} wrap="nowrap" data-testid="legend-entry">
      <div data-testid="legend-swatch" style={swatchStyle(entry)} />
      <Text size="xs" c="dark.0" lineClamp={1}>
        {entry.label}
      </Text>
    </Group>
  );
}
