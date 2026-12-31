import { Group, NumberInput, Text } from '@mantine/core';
import { layerStyle, useAgentLayerStore, type AgentLayer } from '../../store/agentLayers';
import { changeLayers } from '../../store/layerHistory';
import { geometryKinds, type SymbolSize } from './symbology';

const DIMENSIONS = {
  radius: { label: 'Point radius', smallest: 0.5 },
  lineWidth: { label: 'Line width', smallest: 0 },
} as const;

type Dimension = keyof typeof DIMENSIONS;

export function sizeDimensions(layer: AgentLayer): Dimension[] {
  const kinds = geometryKinds(layer.sourceGeojson ?? layer.geojson);
  const hasLines = kinds.includes('line') || kinds.includes('polygon');
  return [...(kinds.includes('point') ? (['radius'] as const) : []), ...(hasLines ? (['lineWidth'] as const) : [])];
}

interface SizeInputProps {
  dimension: Dimension;
  className?: string;
  size: SymbolSize | undefined;
  unsetSize: number;
  onChange: (size: SymbolSize) => void;
}

function SizeInput({ dimension, className, size, unsetSize, onChange }: SizeInputProps) {
  const { label, smallest } = DIMENSIONS[dimension];
  const name = className ? `${label} of ${className}` : label;
  return (
    <NumberInput
      size="xs"
      w={54}
      min={smallest}
      max={100}
      step={0.5}
      decimalScale={2}
      value={size?.[dimension] ?? ''}
      placeholder={String(unsetSize)}
      aria-label={name}
      title={`${name} in pixels`}
      style={{ flexShrink: 0 }}
      onChange={(value) => {
        if (value === '') onChange({ [dimension]: undefined });
        else if (Number(value) >= smallest) onChange({ [dimension]: Number(value) });
      }}
    />
  );
}

export function ClassSizeInputs({
  layer,
  className,
  size,
  onChange,
}: {
  layer: AgentLayer;
  className: string;
  size: SymbolSize | undefined;
  onChange: (size: SymbolSize) => void;
}) {
  const style = layerStyle(layer);
  return sizeDimensions(layer).map((dimension) => (
    <SizeInput
      key={dimension}
      dimension={dimension}
      className={className}
      size={size}
      unsetSize={style[dimension]}
      onChange={onChange}
    />
  ));
}

export function LayerSizeInputs({ layer }: { layer: AgentLayer }) {
  const setLayerSize = useAgentLayerStore((s) => s.setLayerSize);
  const { radius, lineWidth } = layerStyle({ ...layer, style: undefined });
  const unsetSizes = { radius, lineWidth };
  return (
    <Group gap="xs">
      {sizeDimensions(layer).map((dimension) => (
        <Group key={dimension} gap={4} wrap="nowrap">
          <Text size="xs" c="dimmed">
            {DIMENSIONS[dimension].label}
          </Text>
          <SizeInput
            dimension={dimension}
            size={layer.style}
            unsetSize={unsetSizes[dimension]}
            onChange={(size) => changeLayers(() => setLayerSize(layer.id, size))}
          />
        </Group>
      ))}
    </Group>
  );
}
