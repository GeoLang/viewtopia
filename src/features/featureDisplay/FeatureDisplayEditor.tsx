import { ActionIcon, Button, Group, MultiSelect, Select, Stack, Text, TextInput } from '@mantine/core';
import { IconPlus, IconX } from '@tabler/icons-react';
import { changeLayers } from '../../store/layerHistory';
import { propertyKeys } from '../../lib/geojsonSources';
import { type AgentLayer, useAgentLayerStore } from '../../store/agentLayers';
import { useColumnLabels } from '../../store/datasetSchemas';
import { RULE_OPS, type RuleOp } from '../symbology/symbology';
import { completeFeatures, type FeatureCondition } from './featureFilter';

export function FeatureDisplayEditor({ layer }: { layer: AgentLayer }) {
  const setFeatureDisplay = useAgentLayerStore((s) => s.setFeatureDisplay);
  const { columnOptions } = useColumnLabels();
  const geojson = completeFeatures(layer);
  const fields = propertyKeys({ id: layer.id, name: layer.name, geojson });
  if (fields.length === 0) return null;

  const conditions = layer.filter ?? [];
  const setConditions = (filter: FeatureCondition[]) =>
    changeLayers(() => setFeatureDisplay(layer.id, { filter }));
  const isNumbered = layer.style?.markerNumberField !== undefined;

  return (
    <Stack gap={6} mt={6} data-testid="feature-display-editor">
      <Group justify="space-between">
        <Text size="xs" c="dimmed">
          Filter
        </Text>
        {conditions.length > 0 && (
          <Text size="xs" c="dimmed" data-testid="layer-filter-count">
            {layer.geojson.features.length} of {geojson.features.length} features
          </Text>
        )}
      </Group>
      {conditions.map((condition, index) => {
        const patch = (changes: Partial<FeatureCondition>) =>
          setConditions(conditions.map((c, i) => (i === index ? { ...c, ...changes } : c)));
        return (
          // conditions have no identity beyond their position
          // biome-ignore lint/suspicious/noArrayIndexKey: see above
          <Group key={index} gap={4} wrap="nowrap" data-testid="layer-filter-condition">
            <Select
              size="xs"
              flex={1}
              aria-label="Filter column"
              data={columnOptions(fields)}
              value={condition.field}
              onChange={(field) => field && patch({ field })}
              allowDeselect={false}
            />
            <Select
              size="xs"
              w={64}
              aria-label="Filter comparison"
              data={RULE_OPS}
              value={condition.op}
              onChange={(op) => op && patch({ op: op as RuleOp })}
              allowDeselect={false}
            />
            <TextInput
              size="xs"
              w={72}
              aria-label="Filter value"
              placeholder="value"
              value={condition.value}
              onChange={(event) => patch({ value: event.currentTarget.value })}
            />
            <ActionIcon
              title="Remove condition"
              aria-label="Remove condition"
              size="xs"
              variant="subtle"
              color="gray"
              onClick={() => setConditions(conditions.filter((_, i) => i !== index))}
            >
              <IconX size={12} />
            </ActionIcon>
          </Group>
        );
      })}
      <Button
        size="compact-xs"
        variant="subtle"
        leftSection={<IconPlus size={12} />}
        onClick={() => setConditions([...conditions, { field: fields[0], op: '==', value: '' }])}
      >
        Add condition
      </Button>
      {!isNumbered && (
        <Select
          size="xs"
          label="Label"
          placeholder="No labels"
          data={columnOptions(fields)}
          value={layer.labelField ?? null}
          onChange={(labelField) =>
            changeLayers(() => setFeatureDisplay(layer.id, { labelField: labelField ?? undefined }))
          }
          clearable
        />
      )}
      <MultiSelect
        size="xs"
        label="Columns shown on click"
        placeholder={layer.clickFields ? undefined : 'All columns'}
        data={columnOptions(fields)}
        value={layer.clickFields ?? []}
        onChange={(clickFields) => changeLayers(() => setFeatureDisplay(layer.id, { clickFields }))}
        clearable
      />
      <Text size="xs" c="dimmed">
        People you share this map with still receive every feature and column.
      </Text>
    </Stack>
  );
}
