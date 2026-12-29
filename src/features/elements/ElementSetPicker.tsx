import { MultiSelect, Select } from '@mantine/core';
import { usePropertyKeyOptions, usePropertyValues, valueOptionsOf } from './propertyChoices';
import type { GroupValues, PropertyValue } from './quantities';

export function ElementSetPicker({
  assetIds,
  chosen,
  noValuesText,
  onChange,
  onError,
}: {
  assetIds: string[];
  chosen: GroupValues;
  noValuesText: string;
  onChange: (chosen: GroupValues) => void;
  onError: (failure: unknown) => void;
}) {
  const keyOptions = usePropertyKeyOptions(assetIds, onError);
  const knownValues = usePropertyValues(assetIds, chosen.key, onError);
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
        placeholder={chosen.values.length === 0 ? noValuesText : undefined}
        // values saved on an older version can be missing in this one
        data={valueOptionsOf([...knownValues, ...chosen.values])}
        value={chosen.values.map((value) => JSON.stringify(value))}
        onChange={(texts) => onChange({ ...chosen, values: texts.map((text) => JSON.parse(text) as PropertyValue) })}
      />
    </>
  );
}
