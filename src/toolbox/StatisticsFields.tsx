import { useMemo } from 'react';
import { Group, MultiSelect, NumberInput, Select, Text } from '@mantine/core';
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
  | 'kernel'
  | 'bandwidthKind'
  | 'bandwidthChoice'
  | 'bandwidthCount'
  | 'bandwidthDistance'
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

  const hasCategory = params.explanatory.some(
    (name) => kinds.get(name) === 'category' || params.categories.includes(name),
  );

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
      {shown.includes('bandwidth') && hasCategory && (
        <Text size="xs" c="yellow">
          Categories that cluster in space often fail in GWR.
        </Text>
      )}
      {shown.includes('kernel') && (
        <Select
          label="Kernel"
          size="xs"
          data={[
            { value: 'bisquare', label: 'Bisquare' },
            { value: 'gaussian', label: 'Gaussian' },
          ]}
          value={params.kernel}
          onChange={(kernel) => onChange({ kernel: kernel as StatisticsParams['kernel'] })}
          allowDeselect={false}
        />
      )}
      {shown.includes('bandwidth') && (
        <>
          <Select
            label="Bandwidth"
            size="xs"
            data={[
              { value: 'adaptive', label: 'A number of features' },
              { value: 'fixed', label: 'A fixed distance' },
            ]}
            value={params.bandwidthKind}
            onChange={(kind) =>
              onChange({ bandwidthKind: kind as StatisticsParams['bandwidthKind'] })
            }
            allowDeselect={false}
          />
          <Group gap={8} wrap="nowrap" align="flex-end">
            <Select
              label="Bandwidth value"
              size="xs"
              style={{ flex: 1 }}
              data={[
                { value: 'aicc', label: 'Search by AICc' },
                { value: 'cross_validation', label: 'Search by cross validation' },
                { value: 'given', label: 'Enter a value' },
              ]}
              value={params.bandwidthChoice}
              onChange={(choice) =>
                onChange({ bandwidthChoice: choice as StatisticsParams['bandwidthChoice'] })
              }
              allowDeselect={false}
            />
            {params.bandwidthChoice === 'given' &&
              (params.bandwidthKind === 'adaptive' ? (
                <NumberInput
                  label="Features in reach"
                  size="xs"
                  w={120}
                  min={1}
                  allowDecimal={false}
                  value={params.bandwidthCount}
                  onChange={(count) => onChange({ bandwidthCount: Number(count) })}
                />
              ) : (
                <NumberInput
                  label="Reach (m)"
                  size="xs"
                  w={120}
                  min={1}
                  value={params.bandwidthDistance}
                  onChange={(distance) => onChange({ bandwidthDistance: Number(distance) })}
                />
              ))}
          </Group>
        </>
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
