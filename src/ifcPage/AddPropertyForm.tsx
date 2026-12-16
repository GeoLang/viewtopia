import { useState } from 'react';
import { Button, Group, Text, TextInput } from '@mantine/core';
import { draftLiteral } from '../features/elements/PropertyValueEditor';
import type { IfcElement } from './ifcElements';

export type AddProperty = (
  elements: IfcElement[],
  key: string,
  value: string | number | boolean,
) => Promise<void>;

export function AddPropertyForm({
  missing,
  propertyKey,
  exampleValue,
  onAddProperty,
}: {
  missing: IfcElement[];
  propertyKey: string;
  exampleValue: string | number | boolean;
  onAddProperty: AddProperty;
}) {
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const name = propertyKey.slice(propertyKey.indexOf('.') + 1);

  const add = () => {
    const literal = draftLiteral(value.trim(), exampleValue);
    if (typeof literal !== typeof exampleValue) {
      setFailure(`${propertyKey} needs a ${typeof exampleValue}.`);
      return;
    }
    setSaving(true);
    setFailure(null);
    onAddProperty(missing, propertyKey, literal)
      .then(() => setValue(''))
      .catch((reason: unknown) => setFailure(reason instanceof Error ? reason.message : String(reason)))
      .finally(() => setSaving(false));
  };

  return (
    <>
      <Group gap="xs" align="flex-end" wrap="nowrap">
        <TextInput
          size="xs"
          flex={1}
          label={`${name} for these ${missing.length}`}
          value={value}
          onChange={(event) => setValue(event.currentTarget.value)}
        />
        <Button size="xs" loading={saving} disabled={value.trim() === ''} onClick={add}>
          Add
        </Button>
      </Group>
      {failure && (
        <Text size="xs" c="red" data-testid="ifc-check-failure">
          {failure}
        </Text>
      )}
    </>
  );
}
