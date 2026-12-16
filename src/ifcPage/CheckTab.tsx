import { useEffect, useMemo, useState } from 'react';
import { Autocomplete, Button, Group, Select, Stack, Text, TextInput } from '@mantine/core';
import { draftLiteral } from '../features/elements/PropertyValueEditor';
import { useElementStore } from '../features/elements/store';
import { ElementList } from './ElementList';
import { elementsWithout, highlightColors, propertyKeys } from './elementGroups';
import type { IfcElement } from './ifcElements';
import { isReadFromTheIfc, splitPropertyKey } from './propertySets';

const MISSING_COLOR = '#e03131';

export function CheckTab({
  elements,
  onAddProperty,
}: {
  elements: IfcElement[];
  onAddProperty: (elements: IfcElement[], key: string, value: string | number | boolean) => Promise<void>;
}) {
  const classes = useMemo(() => [...new Set(elements.map((element) => element.ifcClass))].sort(), [elements]);
  const [ifcClass, setIfcClass] = useState<string | null>(null);
  const [key, setKey] = useState('');
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const checked = useMemo(
    () => (ifcClass === null ? [] : elements.filter((element) => element.ifcClass === ifcClass)),
    [elements, ifcClass],
  );
  const keys = useMemo(() => propertyKeys(checked).filter(isReadFromTheIfc), [checked]);
  const property = splitPropertyKey(key.trim());
  const missing = useMemo(
    () => (splitPropertyKey(key.trim()) === null ? [] : elementsWithout(checked, key.trim())),
    [checked, key],
  );
  const missingIds = missing.map((element) => element.id);

  useEffect(() => {
    useElementStore
      .getState()
      .setColorById(missing.length === 0 ? null : highlightColors(elements, missing, MISSING_COLOR));
  }, [elements, missing]);

  const add = () => {
    const valueElsewhere = elements.find((element) => element.properties[key.trim()])?.properties[key.trim()].value;
    const literal = draftLiteral(value.trim(), valueElsewhere ?? '');
    if (valueElsewhere !== undefined && typeof literal !== typeof valueElsewhere) {
      setFailure(`Other elements have a ${typeof valueElsewhere} in ${key.trim()}.`);
      return;
    }
    setSaving(true);
    setFailure(null);
    onAddProperty(missing, key.trim(), literal)
      .then(() => setValue(''))
      .catch((reason: unknown) => setFailure(reason instanceof Error ? reason.message : String(reason)))
      .finally(() => setSaving(false));
  };

  return (
    <Stack gap="xs">
      <Text size="xs" c="dimmed">
        Elements of the class that have no value for the property turn red.
      </Text>
      <Select size="xs" label="Class" searchable data={classes} value={ifcClass} onChange={setIfcClass} />
      <Autocomplete
        size="xs"
        label="Property"
        placeholder="Pset_WallCommon.FireRating"
        limit={100}
        data={keys}
        value={key}
        onChange={setKey}
      />
      {ifcClass !== null && key.trim() !== '' && property === null && (
        <Text size="xs" c="dimmed">
          Write the property as set name, dot, property name.
        </Text>
      )}
      {ifcClass !== null && property !== null && (
        <Text size="sm" fw={600} c={missing.length === 0 ? 'green' : 'red'} data-testid="ifc-missing">
          {missing.length === 0
            ? `All ${checked.length} have ${property.name}`
            : `${missing.length} of ${checked.length} have no ${property.name}`}
        </Text>
      )}
      {missing.length > 0 && property !== null && (
        <>
          <Group gap="xs" align="flex-end" wrap="nowrap">
            <TextInput
              size="xs"
              flex={1}
              label={`${property.name} for these ${missing.length}`}
              value={value}
              onChange={(event) => setValue(event.currentTarget.value)}
            />
            <Button size="xs" loading={saving} disabled={value.trim() === ''} onClick={add}>
              Add
            </Button>
          </Group>
          <Button size="xs" variant="light" onClick={() => useElementStore.getState().isolateElements(missingIds)}>
            Show only these
          </Button>
          <ElementList key={`${ifcClass} ${key}`} elements={missing} />
        </>
      )}
      {failure && (
        <Text size="xs" c="red" data-testid="ifc-check-failure">
          {failure}
        </Text>
      )}
    </Stack>
  );
}
