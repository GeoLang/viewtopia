import { NumberInput, Select, Stack, Text } from '@mantine/core';
import { propertyKeys } from '../../lib/geojsonSources';
import { useAgentLayerStore, type AgentLayer } from '../../store/agentLayers';
import { useAppStore } from '../../store/app';
import { useColumnLabels } from '../../store/datasetSchemas';
import { changeLayers } from '../../store/layerHistory';
import { geometryKinds, numericValues } from '../symbology/symbology';
import type { LineHeights } from './lineHeights';

const FROM_FILE = 'file';

const optionValue = (from: 'depth' | 'height', field: string) => `${from}:${field}`;

function lineHeightsOf(option: string, addedMetres: number): LineHeights | undefined {
  if (option === FROM_FILE) return addedMetres === 0 ? undefined : { from: 'file', addedMetres };
  const [from, ...field] = option.split(':');
  return from === 'depth'
    ? { from: 'depth', field: field.join(':') }
    : { from: 'height', field: field.join(':'), addedMetres };
}

export function LineHeightsEditor({ layer }: { layer: AgentLayer }) {
  const setLineHeights = useAgentLayerStore((s) => s.setLineHeights);
  const onGlobe = useAppStore((s) => s.activeTab === 'globe' && s.renderer === 'cesium');
  const { columnOptions } = useColumnLabels();
  const { geojson } = layer;
  if (!onGlobe || !geometryKinds(geojson).includes('line')) return null;

  const current = layer.style?.lineHeights;
  const option = !current || current.from === 'file' ? FROM_FILE : optionValue(current.from, current.field);
  const addedMetres = current && current.from !== 'depth' ? current.addedMetres : 0;
  const change = (lineHeights: LineHeights | undefined) => changeLayers(() => setLineHeights(layer.id, lineHeights));

  const columns = columnOptions(
    propertyKeys({ id: layer.id, name: layer.name, geojson }).filter((key) => numericValues(geojson, key).length > 0),
  );
  const columnsAs = (from: 'depth' | 'height', prefix: string) =>
    columns.map(({ value, label }) => ({ value: optionValue(from, value), label: `${prefix}: ${label}` }));
  const withoutNumber =
    current && current.from !== 'file' ? geojson.features.length - numericValues(geojson, current.field).length : 0;

  return (
    <Stack gap={6} mt={6} data-testid="line-heights-editor">
      <Select
        size="xs"
        label="Height of lines on the globe"
        data={[
          { value: FROM_FILE, label: 'As in the file' },
          ...columnsAs('depth', 'Metres below the ground'),
          ...columnsAs('height', 'Height in metres'),
        ]}
        value={option}
        onChange={(value) => value && change(lineHeightsOf(value, addedMetres))}
        allowDeselect={false}
      />
      {current?.from !== 'depth' && (
        <NumberInput
          size="xs"
          label="Metres to add"
          description="With terrain on, heights above sea level need the geoid height of the place."
          decimalScale={2}
          value={addedMetres}
          onChange={(value) => change(lineHeightsOf(option, Number(value)))}
        />
      )}
      {withoutNumber > 0 && (
        <Text size="xs" c="dimmed" data-testid="lines-without-height">
          {withoutNumber} of {geojson.features.length} features have no number in this column and are drawn as in the
          file.
        </Text>
      )}
    </Stack>
  );
}
