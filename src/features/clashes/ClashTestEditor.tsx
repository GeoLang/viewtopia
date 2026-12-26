import { useState } from 'react';
import { Button, Checkbox, Fieldset, Group, MultiSelect, NumberInput, Select, Stack, TextInput } from '@mantine/core';
import { randomUuid } from '../../lib/randomUuid';
import { useTiles3dLayerStore } from '../../store/tiles3dLayers';
import type { ElementFilter } from '../elements/elementService';
import { CLASS_KEY, usePropertyKeyOptions, usePropertyValues, valueOptionsOf } from '../elements/propertyChoices';
import { groupValuesOf, valuesFilter, type GroupValues, type PropertyValue } from '../elements/quantities';
import { isIfcFileName, tiletopiaAssetId } from '../elements/store';
import type { ClashTest, ListedClashTest } from './clashTests';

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

function ElementSetPicker({
  assetId,
  chosen,
  onChange,
  onError,
}: {
  assetId: string;
  chosen: GroupValues;
  onChange: (chosen: GroupValues) => void;
  onError: (failure: unknown) => void;
}) {
  const keyOptions = usePropertyKeyOptions(assetId, onError);
  const knownValues = usePropertyValues(assetId, chosen.key, onError);
  return (
    <>
      <Select
        size="xs"
        label="Pick by"
        searchable
        allowDeselect={false}
        data={keyOptions}
        value={chosen.key}
        onChange={(key) => {
          if (key !== null && key !== chosen.key) onChange({ key, values: [] });
        }}
      />
      <MultiSelect
        size="xs"
        label="Values"
        searchable
        placeholder={chosen.values.length === 0 ? 'Every element' : undefined}
        // values saved on an older version can be missing in this one
        data={valueOptionsOf([...knownValues, ...chosen.values])}
        value={chosen.values.map((value) => JSON.stringify(value))}
        onChange={(texts) => onChange({ ...chosen, values: texts.map((text) => JSON.parse(text) as PropertyValue) })}
      />
    </>
  );
}

export function ClashTestEditor({
  assetId,
  test,
  onSave,
  onCancel,
  onError,
}: {
  assetId: string;
  test: ListedClashTest | null;
  onSave: (test: ClashTest) => Promise<void>;
  onCancel: () => void;
  onError: (failure: unknown) => void;
}) {
  const layers = useTiles3dLayerStore((s) => s.layers);
  const [name, setName] = useState(test?.name ?? '');
  const [first, setFirst] = useState(() => chosenValues(test?.first.filter));
  const [second, setSecond] = useState(() => chosenValues(test?.second.filter));
  const [secondModelId, setSecondModelId] = useState(test?.second.baseAssetId ?? assetId);
  const [overlap, setOverlap] = useState<number | string>(
    test ? test.overlapToleranceMetres * 1000 : DEFAULT_OVERLAP_MILLIMETRES,
  );
  const [clearance, setClearance] = useState<number | string>(
    test?.clearanceMetres ? test.clearanceMetres * 1000 : '',
  );
  const [includeTouching, setIncludeTouching] = useState(test?.includeTouching ?? false);
  const [saving, setSaving] = useState(false);

  const modelNames = new Map([[assetId, 'This model']]);
  if (test?.second.baseAssetId) modelNames.set(test.second.baseAssetId, test.secondModelName ?? 'A deleted model');
  for (const layer of layers) {
    const layerAssetId = tiletopiaAssetId(layer.url);
    if (layerAssetId !== null && isIfcFileName(layer.name) && !modelNames.has(layerAssetId)) {
      modelNames.set(layerAssetId, layer.name);
    }
  }

  const save = () => {
    setSaving(true);
    onSave({
      id: test?.id ?? randomUuid(),
      name: name.trim(),
      first: { filter: filterOf(first) },
      second: { baseAssetId: secondModelId === assetId ? null : secondModelId, filter: filterOf(second) },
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
        <ElementSetPicker assetId={assetId} chosen={first} onChange={setFirst} onError={onError} />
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
        <ElementSetPicker assetId={secondModelId} chosen={second} onChange={setSecond} onError={onError} />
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
