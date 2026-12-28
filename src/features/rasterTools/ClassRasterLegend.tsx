import { Stack, Text } from '@mantine/core';
import { useEffect, useState } from 'react';
import { LegendRow } from '../symbology/LegendRow';
import { ogcLayerVisible, useOgcLayerStore } from '../../store/ogcLayers';
import { classLabel } from './ClassSummaries';
import type { ClassArea, RasterTileJson } from './rasterOps';

const RESULT_TILES = /^(.*\/assets\/[^/]+\/imagery\/)\{z\}\/\{x\}\/\{y\}\.png(\?.*)?$/;
const MOST_CLASSES_IN_LEGEND = 50;

interface ClassRaster {
  id: string;
  name: string;
  classes: ClassArea[];
}

// tiletopia opens the description of tiles with the key in their address
async function readClasses(tilesUrl: string): Promise<ClassArea[]> {
  const [, tiles, query = ''] = RESULT_TILES.exec(tilesUrl) ?? [];
  if (!tiles) return [];
  const response = await fetch(`${tiles}tilejson.json${query}`);
  if (!response.ok) return [];
  const { summary }: Partial<RasterTileJson> = await response.json();
  if (summary?.kind !== 'classes') return [];
  const drawn = summary.areas.filter(({ color }) => color);
  return drawn.length <= MOST_CLASSES_IN_LEGEND ? drawn : [];
}

const classesByUrl = new Map<string, Promise<ClassArea[]>>();

function classesOf(tilesUrl: string): Promise<ClassArea[]> {
  const known = classesByUrl.get(tilesUrl);
  if (known) return known;
  // fetch rejects when the server is not reached
  const read = readClasses(tilesUrl).catch(() => {
    classesByUrl.delete(tilesUrl);
    return [];
  });
  classesByUrl.set(tilesUrl, read);
  return read;
}

export function useClassRasters(): ClassRaster[] {
  const layers = useOgcLayerStore((state) => state.layers);
  const [classes, setClasses] = useState<Record<string, ClassArea[]>>({});
  useEffect(() => {
    for (const { url } of layers.filter(({ type }) => type === 'xyz')) {
      void classesOf(url).then((found) => {
        if (found.length > 0) setClasses((current) => (current[url] ? current : { ...current, [url]: found }));
      });
    }
  }, [layers]);
  return layers.flatMap((layer) =>
    ogcLayerVisible(layer) && classes[layer.url] ? [{ id: layer.id, name: layer.name, classes: classes[layer.url] }] : [],
  );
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
