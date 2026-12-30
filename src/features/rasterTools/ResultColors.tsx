import { Select } from '@mantine/core';
import { rampHexColors } from '../../raster/renderer';
import type { ColorRamp } from '../../raster/types';
import { useOgcLayerStore } from '../../store/ogcLayers';
import { COLOR_RAMPS } from '../symbology/symbology';
import { rasterTilesUrl, type RasterOpSummary, type StartedRasterOp } from './rasterOps';

export function hasOneColorRamp(summary: RasterOpSummary): boolean {
  // a fall or a rise has its own colours
  return summary.kind === 'values' && summary.bands.length === 1 && !summary.change && !summary.unusual;
}

export function ResultColors({ started }: { started: StartedRasterOp }) {
  const standardUrl = rasterTilesUrl(started);
  const urlWith = (ramp: ColorRamp) => `${standardUrl}&colors=${rampHexColors(ramp).join(',')}`;
  const layer = useOgcLayerStore(({ layers }) => layers.find(({ url }) => url.startsWith(standardUrl)));
  if (!layer) return null;
  return (
    <Select
      size="xs"
      label="Colours"
      placeholder="Standard"
      clearable
      data={COLOR_RAMPS}
      value={COLOR_RAMPS.find((ramp) => urlWith(ramp) === layer.url) ?? null}
      onChange={(ramp) =>
        useOgcLayerStore.getState().putLayer({ ...layer, url: ramp ? urlWith(ramp as ColorRamp) : standardUrl })
      }
    />
  );
}
