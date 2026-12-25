import { Group, ScrollArea, Stack, Text } from '@mantine/core';
import { layerColor, useAgentLayerStore, visibleLayers } from '../../store/agentLayers';
import { useColumnLabels } from '../../store/datasetSchemas';
import { useTiles3dLayerStore } from '../../store/tiles3dLayers';
import { usableVoxelStyle, voxelLegend } from '../voxels/voxelStyle';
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

function LegendRow({ entry }: { entry: LegendEntry }) {
  return (
    <Group gap={6} wrap="nowrap" data-testid="legend-entry">
      <div data-testid="legend-swatch" style={swatchStyle(entry)} />
      <Text size="xs" c="dark.0" lineClamp={1}>
        {entry.label}
      </Text>
    </Group>
  );
}

/**
 * Auto-generated legend over every agent layer: one swatch per symbology class,
 * or the layer's single colour when it has none.
 */
export function LegendPanel() {
  const layers = visibleLayers(useAgentLayerStore((s) => s.layers));
  const { columnLabel } = useColumnLabels();
  const tiles3dLayers = useTiles3dLayerStore((s) => s.layers);
  const loadedVoxels = useTiles3dLayerStore((s) => s.loadedVoxels);
  const voxelLayers = tiles3dLayers.filter((layer) => loadedVoxels[layer.id]);

  return (
    <ScrollArea flex={1} data-testid="legend-panel">
      <Stack gap="sm">
        {layers.length === 0 && voxelLayers.length === 0 && (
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
                  <LegendRow key={`${entry.color}-${entry.label}`} entry={entry} />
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
        {voxelLayers.map((layer) => {
          const style = usableVoxelStyle(layer.voxelStyle, loadedVoxels[layer.id].provider);
          return (
            <Stack key={layer.id} gap={4} data-testid="legend-layer">
              <Text size="xs" fw={600} c="white" lineClamp={1}>
                {layer.name}
                <Text span size="xs" c="dimmed">
                  {' '}
                  by {style.variable}
                </Text>
              </Text>
              {voxelLegend(style).map((entry) => (
                <LegendRow key={entry.color} entry={entry} />
              ))}
            </Stack>
          );
        })}
      </Stack>
    </ScrollArea>
  );
}
