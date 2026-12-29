import { useState } from 'react';
import { Button, Checkbox, Fieldset, Group, NumberInput, Select, Stack, TextInput } from '@mantine/core';
import { randomUuid } from '../../lib/randomUuid';
import { useTiles3dLayerStore } from '../../store/tiles3dLayers';
import type { ElementFilter } from '../elements/elementService';
import { ElementSetPicker } from '../elements/ElementSetPicker';
import { CLASS_KEY } from '../elements/propertyChoices';
import { groupValuesOf, valuesFilter, type GroupValues } from '../elements/quantities';
import { isIfcFileName, tiletopiaAssetId } from '../elements/store';
import type { ClashModel, ClashTest, ListedClashTest } from './clashTests';

const DEFAULT_OVERLAP_MILLIMETRES = 10;
const MOST_OVERLAP_MILLIMETRES = 1_000;
const MOST_CLEARANCE_MILLIMETRES = 10_000;
const EVERY_ELEMENT: GroupValues = { key: CLASS_KEY, values: [] };

function chosenValues(filter: ElementFilter | null | undefined): GroupValues {
  return (filter && groupValuesOf(filter)) ?? EVERY_ELEMENT;
}

function filterOf({ key, values }: GroupValues): ElementFilter | null {
  return values.length === 0 ? null : valuesFilter(key, values);
}

export function canBeEdited({ first, second }: ClashTest): boolean {
  return [first.filter, second.filter].every((filter) => filter === null || groupValuesOf(filter) !== null);
}

export function ClashTestEditor({
  models,
  test,
  onSave,
  onCancel,
  onError,
}: {
  models: ClashModel[];
  test: ListedClashTest | null;
  onSave: (firstAssetId: string, test: ClashTest) => Promise<void>;
  onCancel: () => void;
  onError: (failure: unknown) => void;
}) {
  const layers = useTiles3dLayerStore((s) => s.layers);
  const [name, setName] = useState(test?.name ?? '');
  const [first, setFirst] = useState(() => chosenValues(test?.first.filter));
  const [second, setSecond] = useState(() => chosenValues(test?.second.filter));
  const [firstModelId, setFirstModelId] = useState(test?.firstAssetId ?? models[0].assetId);
  const [secondModelId, setSecondModelId] = useState(() => {
    if (!test) return (models[1] ?? models[0]).assetId;
    const savedId = test.second.baseAssetId;
    if (savedId === null) return test.firstAssetId;
    return models.find(({ baseAssetId }) => baseAssetId === savedId)?.assetId ?? savedId;
  });
  const [overlap, setOverlap] = useState<number | string>(
    test ? test.overlapToleranceMetres * 1000 : DEFAULT_OVERLAP_MILLIMETRES,
  );
  const [clearance, setClearance] = useState<number | string>(
    test?.clearanceMetres ? test.clearanceMetres * 1000 : '',
  );
  const [includeTouching, setIncludeTouching] = useState(test?.includeTouching ?? false);
  const [saving, setSaving] = useState(false);

  const modelNames = new Map(
    models.length === 1 ? [[models[0].assetId, 'This model']] : models.map(({ assetId, name }) => [assetId, name]),
  );
  if (!modelNames.has(secondModelId)) modelNames.set(secondModelId, test?.secondModelName ?? 'A deleted model');
  for (const layer of layers) {
    const layerAssetId = tiletopiaAssetId(layer.url);
    if (layerAssetId !== null && isIfcFileName(layer.name) && !modelNames.has(layerAssetId)) {
      modelNames.set(layerAssetId, layer.name);
    }
  }

  const save = () => {
    setSaving(true);
    onSave(firstModelId, {
      id: test?.id ?? randomUuid(),
      name: name.trim(),
      first: { filter: filterOf(first) },
      second: { baseAssetId: secondModelId === firstModelId ? null : secondModelId, filter: filterOf(second) },
      overlapToleranceMetres: Number(overlap) / 1000,
      clearanceMetres: Number(clearance) > 0 ? Number(clearance) / 1000 : null,
      includeTouching,
    })
      .catch(onError)
      .finally(() => setSaving(false));
  };

  return (
    <Stack gap="xs" data-testid="clash-test-editor">
      <TextInput size="xs" label="Name" value={name} onChange={(event) => setName(event.currentTarget.value)} />
      <Fieldset legend="First set" p="xs">
        {models.length > 1 && (
          <Select
            size="xs"
            label="Model"
            description={test ? 'The test is saved on this model.' : undefined}
            disabled={test !== null}
            allowDeselect={false}
            data={models.map(({ assetId, name }) => ({ value: assetId, label: name }))}
            value={firstModelId}
            onChange={(id) => {
              if (id === null || id === firstModelId) return;
              setFirstModelId(id);
              setFirst(EVERY_ELEMENT);
            }}
          />
        )}
        <ElementSetPicker noValuesText="Every element" assetIds={[firstModelId]} chosen={first} onChange={setFirst} onError={onError} />
      </Fieldset>
      <Fieldset legend="Second set" p="xs">
        <Select
          size="xs"
          label="Model"
          description="Another model has to be on the globe to be listed."
          allowDeselect={false}
          data={[...modelNames].map(([value, label]) => ({ value, label }))}
          value={secondModelId}
          onChange={(id) => {
            if (id === null || id === secondModelId) return;
            setSecondModelId(id);
            setSecond(EVERY_ELEMENT);
          }}
        />
        <ElementSetPicker noValuesText="Every element" assetIds={[secondModelId]} chosen={second} onChange={setSecond} onError={onError} />
      </Fieldset>
      <Group gap={4} grow align="flex-end">
        <NumberInput
          size="xs"
          label="Overlap deeper than, mm"
          min={0}
          max={MOST_OVERLAP_MILLIMETRES}
          value={overlap}
          onChange={setOverlap}
        />
        <NumberInput
          size="xs"
          label="Gap smaller than, mm"
          placeholder="Not checked"
          min={0}
          max={MOST_CLEARANCE_MILLIMETRES}
          value={clearance}
          onChange={setClearance}
        />
      </Group>
      <Checkbox
        size="xs"
        label="Include elements that only touch"
        disabled={!(Number(clearance) > 0)}
        checked={includeTouching}
        onChange={(event) => setIncludeTouching(event.currentTarget.checked)}
      />
      <Group gap={4}>
        <Button
          size="compact-xs"
          color="violet"
          disabled={name.trim() === '' || overlap === ''}
          loading={saving}
          onClick={save}
        >
          Save
        </Button>
        <Button size="compact-xs" variant="subtle" color="gray" onClick={onCancel}>
          Cancel
        </Button>
      </Group>
    </Stack>
  );
}
