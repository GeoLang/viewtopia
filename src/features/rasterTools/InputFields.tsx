import { Select } from '@mantine/core';
import { useGeoJsonSources } from '../../lib/geojsonSources';
import type { ReadyAsset } from '../../lib/tiletopiaAssets';
import { hasPolygons } from './layerShapes';
import type { RasterOpSetting } from './rasterOps';

export const TERRAIN: ReadyAsset = { id: 'terrain', name: 'terrain', assetType: 'terrain' };

export function rasterOptions(rasters: ReadyAsset[], hasTerrain: boolean) {
  return [
    ...(hasTerrain ? [{ value: TERRAIN.id, label: 'Terrain of this server' }] : []),
    { group: 'My rasters', items: rasters.map(({ id, name }) => ({ value: id, label: name })) },
  ];
}

interface InputFieldProps {
  setting: RasterOpSetting;
  isRequired: boolean;
  value: string;
  onChange: (value: string) => void;
}

export function RasterField({ setting, isRequired, value, onChange, rasters }: InputFieldProps & { rasters: ReadyAsset[] }) {
  return (
    <Select
      size="xs"
      label={setting.title}
      placeholder="Pick a raster"
      searchable
      withAsterisk={isRequired}
      allowDeselect={false}
      data={rasterOptions(rasters, setting['x-values'] !== 'classes')}
      value={value || null}
      onChange={(id) => onChange(id ?? '')}
    />
  );
}

export function OutlineField({ setting, isRequired, value, onChange }: InputFieldProps) {
  const layers = useGeoJsonSources().filter(hasPolygons);
  return (
    <Select
      size="xs"
      label={setting.title}
      placeholder={layers.length > 0 ? 'Pick a layer' : 'Draw a polygon or add a layer of areas'}
      disabled={layers.length === 0}
      withAsterisk={isRequired}
      allowDeselect={false}
      data={layers.map(({ id, name }) => ({ value: id, label: name }))}
      value={layers.some(({ id }) => id === value) ? value : null}
      onChange={(id) => onChange(id ?? '')}
    />
  );
}
