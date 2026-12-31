import { Group, Text } from '@mantine/core';
import type { LayerLegendEntry } from './layerLegend';

const SWATCH = 14;

function swatchStyle({ color, radius, lineWidth, outline }: LayerLegendEntry) {
  if (radius !== undefined) {
    return { background: color, width: radius * 2, height: radius * 2, borderRadius: '50%', flexShrink: 0 };
  }
  if (lineWidth !== undefined) return { background: color, width: SWATCH, height: lineWidth, flexShrink: 0 };
  return {
    background: color,
    width: SWATCH,
    height: SWATCH,
    borderRadius: 3,
    flexShrink: 0,
    ...(outline ? { border: `${outline.width}px solid ${outline.color}`, boxSizing: 'content-box' as const } : {}),
  };
}

export function LegendRow({ entry }: { entry: LayerLegendEntry }) {
  return (
    <Group gap={6} wrap="nowrap" data-testid="legend-entry">
      <div data-testid="legend-swatch" style={swatchStyle(entry)} />
      <Text size="xs" c="dark.0" lineClamp={1}>
        {entry.label}
      </Text>
    </Group>
  );
}
