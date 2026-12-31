import { useState } from 'react';
import { Button, Group, NumberInput, Select, Stack, Text } from '@mantine/core';
import type { VoxelPrimitive } from 'cesium';
import type { ColorRamp } from '../../raster/types';
import { changeLayers } from '../../store/layerHistory';
import { useTiles3dLayerStore, type Tiles3dLayer } from '../../store/tiles3dLayers';
import { COLOR_RAMPS } from '../symbology/symbology';
import { formatVoxelValue, fullRangeStyle, usableVoxelStyle, type VoxelStyle } from './voxelStyle';

function RangeFields({ style, onChange }: { style: VoxelStyle; onChange: (style: VoxelStyle) => void }) {
  const [typed, setTyped] = useState<{ minimum?: number | string; maximum?: number | string }>({});
  const { minimum, maximum } = { ...style, ...typed };
  const isRange = typeof minimum === 'number' && typeof maximum === 'number' && minimum <= maximum;
  const commit = () => {
    if (!isRange) return;
    setTyped({});
    if (minimum !== style.minimum || maximum !== style.maximum) onChange({ ...style, minimum, maximum });
  };
  const field = (label: string, name: 'minimum' | 'maximum') => (
    <NumberInput
      size="xs"
      label={label}
      hideControls
      value={typed[name] ?? Number(formatVoxelValue(style[name]))}
      error={!isRange}
      onChange={(changed) => setTyped({ ...typed, [name]: changed })}
      onBlur={commit}
      onKeyDown={(event) => event.key === 'Enter' && commit()}
    />
  );
  return (
    <>
      <Group gap={4} wrap="nowrap" grow align="flex-start">
        {field('From', 'minimum')}
        {field('To', 'maximum')}
      </Group>
      <Text size="xs" c={isRange ? 'dimmed' : 'red'}>
        {isRange ? 'Cells outside the range are hidden.' : 'Give two numbers, the lower one first.'}
      </Text>
    </>
  );
}

export function VoxelStyleEditor({ layer, primitive }: { layer: Tiles3dLayer; primitive: VoxelPrimitive }) {
  const { provider } = primitive;
  const style = usableVoxelStyle(layer.voxelStyle, provider);
  const setStyle = (voxelStyle: VoxelStyle) =>
    changeLayers(() => useTiles3dLayerStore.getState().setVoxelStyle(layer.id, voxelStyle));
  return (
    <Stack gap="xs" mt="xs" data-testid="voxel-style-editor">
      <Select
        size="xs"
        label="Variable"
        allowDeselect={false}
        data={provider.names}
        value={style.variable}
        onChange={(variable) => variable && setStyle(fullRangeStyle(provider, variable, style.ramp))}
      />
      <RangeFields
        key={style.variable}
        style={style}
        onChange={setStyle}
      />
      <Select
        size="xs"
        label="Palette"
        allowDeselect={false}
        data={COLOR_RAMPS}
        value={style.ramp}
        onChange={(ramp) => ramp && setStyle({ ...style, ramp: ramp as ColorRamp })}
      />
      <Button
        size="compact-xs"
        variant="default"
        onClick={() => setStyle(fullRangeStyle(provider, style.variable, style.ramp))}
      >
        Whole range
      </Button>
    </Stack>
  );
}
