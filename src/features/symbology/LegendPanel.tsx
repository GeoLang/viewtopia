import { Group, ScrollArea, Stack, Text } from '@mantine/core';
import { layerColor, useAgentLayerStore } from '../../store/agentLayers';
import { useColumnLabels } from '../../store/datasetSchemas';
import { legendEntries, symbologyField, type LegendEntry } from './symbology';

const SWATCH = 14;

/** A class that sizes its points shows the size, so the legend reads as the map does. */
function swatchStyle(entry: LegendEntry) {
  const side = entry.radius === undefined ? SWATCH : entry.radius * 2;
  return {
    background: entry.color,
    width: side,
    height: side,
    borderRadius: entry.radius === undefined ? 3 : '50%',
    flexShrink: 0,
  };
}

/**
 * Auto-generated legend over every agent layer: one swatch per symbology class,
 * or the layer's single colour when it has none.
 */
export function LegendPanel() {
  const layers = useAgentLayerStore((s) => s.layers);
  const { columnLabel } = useColumnLabels();

  return (
    <ScrollArea flex={1} data-testid="legend-panel">
      <Stack gap="sm">
        {layers.length === 0 && (
          <Text c="dimmed" size="xs" ta="center" py="xs">
            No layers loaded
          </Text>
        )}
        {layers.map((layer) => {
          const sym = layer.symbology;
          const symField = sym && symbologyField(sym);
          const field = symField && columnLabel(symField);
          return (
            <Stack key={layer.id} gap={4} data-testid="legend-layer">
              <Text size="xs" fw={600} c="white" lineClamp={1}>
                {layer.name}
                {field && (
                  <Text span size="xs" c="dimmed">
                    {' '}
                    by {field}
                  </Text>
                )}
              </Text>
              {sym ? (
                legendEntries(sym).map((entry) => (
                  <Group key={`${entry.color}-${entry.label}`} gap={6} wrap="nowrap" data-testid="legend-entry">
                    <div data-testid="legend-swatch" style={swatchStyle(entry)} />
                    <Text size="xs" c="dark.0" lineClamp={1}>
                      {entry.label}
                    </Text>
                  </Group>
                ))
              ) : (
                <Group gap={6} wrap="nowrap" data-testid="legend-entry">
                  <div
                    data-testid="legend-swatch"
                    style={swatchStyle({ color: layerColor(layer), label: '' })}
                  />
                  <Text size="xs" c="dimmed">
                    single colour
                  </Text>
                </Group>
              )}
            </Stack>
          );
        })}
      </Stack>
    </ScrollArea>
  );
}
