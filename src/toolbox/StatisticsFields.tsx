import { useMemo } from 'react';
import { Group, MultiSelect, NumberInput, Select } from '@mantine/core';
import type { ParamKey } from './catalog';
import { columnKinds } from './columns';
import type { ToolParams } from './engine';
import { useColumnLabels } from '../store/datasetSchemas';

type StatisticsParams = Pick<
  ToolParams,
  | 'dependent'
  | 'explanatory'
  | 'categories'
  | 'value'
  | 'neighbourRule'
  | 'neighbourCount'
  | 'neighbourDistance'
>;

export function StatisticsFields({
  input,
  shown,
  params,
  onChange,
}: {
  input: GeoJSON.FeatureCollection | null;
  shown: readonly ParamKey[];
  params: StatisticsParams;
  onChange: (patch: Partial<StatisticsParams>) => void;
}) {
  const { columnOptions } = useColumnLabels();
  const kinds = useMemo(() => (input ? columnKinds(input) : new Map<string, never>()), [input]);
  const columns = [...kinds.keys()];
  const numbers = columns.filter((name) => kinds.get(name) === 'number');
  const numericExplanatory = params.explanatory.filter((name) => kinds.get(name) === 'number');

  return (
    <>
      {shown.includes('value') && (
        <Select
          label="Value"
          size="xs"
          data={columnOptions(numbers)}
          value={params.value || null}
          onChange={(value) => onChange({ value: value ?? '' })}
          placeholder="pick a number column"
        />
      )}
      {shown.includes('dependent') && (
        <Select
          label="Dependent variable"
          size="xs"
          data={columnOptions(numbers)}
          value={params.dependent || null}
          onChange={(dependent) =>
            onChange({
              dependent: dependent ?? '',
              explanatory: params.explanatory.filter((name) => name !== dependent),
            })
          }
          placeholder="the column to explain"
        />
      )}
      {shown.includes('explanatory') && (
        <MultiSelect
          label="Explanatory variables"
          size="xs"
          data={columnOptions(columns.filter((name) => name !== params.dependent))}
          value={params.explanatory}
          onChange={(explanatory) =>
            onChange({
              explanatory,
              categories: params.categories.filter((name) => explanatory.includes(name)),
            })
          }
          placeholder="pick the columns"
        />
      )}
      {shown.includes('explanatory') && numericExplanatory.length > 0 && (
        <MultiSelect
          label="Treat as category"
          size="xs"
          data={columnOptions(numericExplanatory)}
          value={params.categories}
          onChange={(categories) => onChange({ categories })}
          placeholder="codes such as a zone number"
        />
      )}
      {shown.includes('neighbours') && (
        <Group gap={8} wrap="nowrap" align="flex-end">
          <Select
            label="Neighbours"
            size="xs"
            style={{ flex: 1 }}
            data={[
              { value: 'nearest', label: 'Nearest features' },
              { value: 'within', label: 'Within a distance' },
            ]}
            value={params.neighbourRule}
            onChange={(rule) =>
              onChange({ neighbourRule: rule as StatisticsParams['neighbourRule'] })
            }
            allowDeselect={false}
          />
          {params.neighbourRule === 'nearest' ? (
            <NumberInput
              label="Neighbour count"
              size="xs"
              w={120}
              min={1}
              allowDecimal={false}
              value={params.neighbourCount}
              onChange={(count) => onChange({ neighbourCount: Number(count) })}
            />
          ) : (
            <NumberInput
              label="Distance (m)"
              size="xs"
              w={120}
              min={1}
              value={params.neighbourDistance}
              onChange={(distance) => onChange({ neighbourDistance: Number(distance) })}
            />
          )}
        </Group>
      )}
    </>
  );
}
