import { Stack, Text } from '@mantine/core';
import { useLayerOrder } from '../../store/layerOrder';
import { ogcLayerVisible, useOgcLayerStore } from '../../store/ogcLayers';
import type { LayerLegendEntry } from '../symbology/layerLegend';
import { LegendRow } from '../symbology/LegendRow';
import { localRasterIn } from './drawLocalRaster';
import { localRaster } from './localRasters';

interface RasterLegend {
  id: string;
  name: string;
  legend: LayerLegendEntry[];
}

export function useLocalRasterLegends(): RasterLegend[] {
  const layers = useOgcLayerStore((state) => state.layers);
  const order = useLayerOrder();
  const topFirst = [...layers].sort((left, right) => order.indexOf(right.id) - order.indexOf(left.id));
  return topFirst.filter(ogcLayerVisible).flatMap((layer) => {
    const rasterId = localRasterIn(layer);
    const legend = rasterId ? localRaster(rasterId).legend : [];
    return legend.length > 0 ? [{ id: layer.id, name: layer.name, legend }] : [];
  });
}

export function LocalRasterLegend({ raster: { name, legend } }: { raster: RasterLegend }) {
  return (
    <Stack gap={4} data-testid="legend-layer">
      <Text size="xs" fw={600} c="white" lineClamp={1}>
        {name}
      </Text>
      {legend.map((entry) => (
        <LegendRow key={`${entry.color} ${entry.label}`} entry={entry} />
      ))}
    </Stack>
  );
}
