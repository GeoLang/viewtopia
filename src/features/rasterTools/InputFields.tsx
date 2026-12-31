import { useMemo } from 'react';
import { MultiSelect, Select, Text, type ComboboxData } from '@mantine/core';
import { useGeoJsonSources } from '../../lib/geojsonSources';
import { localRasterIn } from '../localRasters/drawLocalRaster';
import { useOgcLayerStore } from '../../store/ogcLayers';
import type { ReadyAsset } from '../../lib/tiletopiaAssets';
import { useColumnLabels } from '../../store/datasetSchemas';
import { hasPolygons, numberColumnsOf, shapesWithoutNumber, type LayerColumn } from './layerShapes';
import type { RasterOpSetting } from './rasterOps';

export const TERRAIN: ReadyAsset = { id: 'terrain', name: 'terrain', assetType: 'terrain', isPublic: true };

export const LOCAL_RASTER = 'local-raster';

export function useLocalRasters(): ReadyAsset[] {
  const layers = useOgcLayerStore((state) => state.layers);
  return useMemo(
    () =>
      layers.flatMap((layer) => {
        const id = localRasterIn(layer);
        return id ? [{ id, name: layer.name, assetType: LOCAL_RASTER, isPublic: false }] : [];
      }),
    [layers],
  );
}

export function rasterOptions(rasters: ReadyAsset[], hasTerrain: boolean): ComboboxData {
  const itemsOf = (areLocal: boolean) =>
    rasters
      .filter(({ assetType }) => (assetType === LOCAL_RASTER) === areLocal)
      .map(({ id, name }) => ({ value: id, label: name }));
  const groups = [
    { group: 'My rasters', items: itemsOf(false) },
    { group: 'On this computer', items: itemsOf(true) },
  ];
  return [
    ...(hasTerrain ? [{ value: TERRAIN.id, label: 'Terrain of this server' }] : []),
    ...groups.filter(({ items }) => items.length > 0),
  ];
}

interface InputFieldProps {
  setting: RasterOpSetting;
  isRequired: boolean;
  value: string;
  onChange: (value: string) => void;
}

export function RasterField({ setting, isRequired, value, onChange, rasters }: InputFieldProps & { rasters: ReadyAsset[] }) {
  const areLocal = rasters.some(({ assetType }) => assetType === LOCAL_RASTER);
  return (
    <Select
      size="xs"
      label={setting.title}
      placeholder="Pick a raster"
      searchable
      withAsterisk={isRequired}
      allowDeselect={false}
      clearable={!isRequired}
      data={rasterOptions(rasters, setting['x-values'] !== 'classes' && !areLocal)}
      value={value || null}
      onChange={(id) => onChange(id ?? '')}
    />
  );
}

export function OutlineField({
  setting,
  isRequired,
  value,
  onChange,
}: Omit<InputFieldProps, 'setting'> & { setting: Pick<RasterOpSetting, 'title'> }) {
  const layers = useGeoJsonSources().filter(hasPolygons);
  return (
    <Select
      size="xs"
      label={setting.title}
      placeholder={layers.length > 0 ? 'Pick a layer' : 'Draw a polygon or add a layer of areas'}
      disabled={layers.length === 0}
      withAsterisk={isRequired}
      allowDeselect={false}
      clearable={!isRequired}
      data={layers.map(({ id, name }) => ({ value: id, label: name }))}
      value={layers.some(({ id }) => id === value) ? value : null}
      onChange={(id) => onChange(id ?? '')}
    />
  );
}

export function RastersField({
  setting,
  isRequired,
  value,
  onChange,
  rasters,
}: Omit<InputFieldProps, 'value' | 'onChange'> & {
  value: string[];
  onChange: (value: string[]) => void;
  rasters: ReadyAsset[];
}) {
  return (
    <MultiSelect
      size="xs"
      label={setting.title}
      placeholder={value.length > 0 ? undefined : 'Pick rasters'}
      searchable
      withAsterisk={isRequired}
      maxValues={setting.maxItems}
      data={rasterOptions(rasters, false)}
      value={value}
      onChange={onChange}
    />
  );
}

export function LayerColumnField({
  setting,
  isRequired,
  value,
  onChange,
}: Omit<InputFieldProps, 'value' | 'onChange'> & {
  value: LayerColumn | null;
  onChange: (value: LayerColumn | null) => void;
}) {
  const layers = useGeoJsonSources();
  const { columnOptions } = useColumnLabels();
  const layer = layers.find(({ id }) => id === value?.layerId);
  const leftOut = layer && value?.column ? shapesWithoutNumber(layer, value.column) : 0;
  return (
    <>
      <Select
        size="xs"
        label={setting.title}
        placeholder={layers.length > 0 ? 'Pick a layer' : 'Draw a shape or add a layer'}
        disabled={layers.length === 0}
        withAsterisk={isRequired}
        allowDeselect={false}
        clearable={!isRequired}
        data={layers.map(({ id, name }) => ({ value: id, label: name }))}
        value={layer?.id ?? null}
        onChange={(layerId) => onChange(layerId ? { layerId, column: null } : null)}
      />
      {layer && (
        <Select
          size="xs"
          aria-label="Column with the number"
          placeholder="1 for every shape, or pick a column"
          clearable
          data={columnOptions(numberColumnsOf(layer))}
          value={value?.column ?? null}
          onChange={(column) => onChange({ layerId: layer.id, column })}
        />
      )}
      {leftOut > 0 && (
        <Text size="xs" c="yellow">
          {leftOut} of {layer?.geojson.features.length} shapes have no number in this column and are left out.
        </Text>
      )}
    </>
  );
}
