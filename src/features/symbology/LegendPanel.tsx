import { ScrollArea, Stack, Text } from '@mantine/core';
import { ClassRasterLegend, useClassRasters } from '../rasterTools/ClassRasterLegend';
import { LocalRasterLegend, useLocalRasterLegends } from '../localRasters/LocalRasterLegend';
import { useAgentLayerStore, visibleLayers } from '../../store/agentLayers';
import { useColumnLabels } from '../../store/datasetSchemas';
import { useLayerOrder } from '../../store/layerOrder';
import { useTiles3dLayerStore } from '../../store/tiles3dLayers';
import { usableVoxelStyle, voxelLegend } from '../voxels/voxelStyle';
import { LiveFeedStatus } from '../liveFeeds/LiveFeedStatus';
import { layerLegend } from './layerLegend';
import { LegendRow } from './LegendRow';
import { symbologyField } from './symbology';

/**
 * Auto-generated legend over every agent layer: one swatch per symbology class,
 * or the layer's single colour when it has none.
 */
export function LegendPanel() {
  const order = useLayerOrder();
  const layers = visibleLayers(useAgentLayerStore((s) => s.layers)).sort(
    (left, right) => order.indexOf(right.id) - order.indexOf(left.id),
  );
  const { columnLabel } = useColumnLabels();
  const tiles3dLayers = useTiles3dLayerStore((s) => s.layers);
  const loadedVoxels = useTiles3dLayerStore((s) => s.loadedVoxels);
  const classRasters = useClassRasters();
  const localRasters = useLocalRasterLegends();
  const voxelLayers = tiles3dLayers.filter((layer) => loadedVoxels[layer.id]);
  const isEmpty = [layers, classRasters, localRasters, voxelLayers].every(({ length }) => length === 0);

  return (
    <ScrollArea flex={1} data-testid="legend-panel">
      <Stack gap="sm">
        {isEmpty && (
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
              <LiveFeedStatus layer={layer} />
              {layerLegend(layer).map((entry) => (
                <LegendRow key={`${entry.color}-${entry.label}`} entry={entry} />
              ))}
            </Stack>
          );
        })}
        {classRasters.map((raster) => (
          <ClassRasterLegend key={raster.id} raster={raster} />
        ))}
        {localRasters.map((raster) => (
          <LocalRasterLegend key={raster.id} raster={raster} />
        ))}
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
