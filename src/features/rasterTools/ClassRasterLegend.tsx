import { Stack, Text } from '@mantine/core';
import { LegendRow } from '../symbology/LegendRow';
import { ogcLayerVisible, useOgcLayerStore } from '../../store/ogcLayers';
import { classLabel } from './ClassSummaries';
import type { ClassArea, RasterOpSummary } from './rasterOps';
import { useResultSummaries } from './resultSummaries';

const MOST_CLASSES_IN_LEGEND = 50;

interface ClassRaster {
  id: string;
  name: string;
  classes: ClassArea[];
}

function drawnClasses(summary: RasterOpSummary | null | undefined): ClassArea[] {
  if (summary?.kind !== 'classes') return [];
  const drawn = summary.areas.filter(({ color }) => color);
  return drawn.length <= MOST_CLASSES_IN_LEGEND ? drawn : [];
}

export function useClassRasters(): ClassRaster[] {
  const rasters = useOgcLayerStore((state) => state.layers).filter(({ type }) => type === 'xyz');
  const summaries = useResultSummaries(rasters.map(({ url }) => url));
  return rasters.filter(ogcLayerVisible).flatMap(({ id, name, url }) => {
    const classes = drawnClasses(summaries[url]);
    return classes.length > 0 ? [{ id, name, classes }] : [];
  });
}

export function ClassRasterLegend({ raster }: { raster: ClassRaster }) {
  return (
    <Stack gap={4} data-testid="legend-layer">
      <Text size="xs" fw={600} c="white" lineClamp={1}>
        {raster.name}
      </Text>
      {raster.classes.map((of) => (
        <LegendRow key={of.value} entry={{ color: of.color ?? '', label: classLabel(of) }} />
      ))}
    </Stack>
  );
}
