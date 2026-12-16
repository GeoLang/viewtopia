import { useEffect, useMemo, useState } from 'react';
import { Autocomplete, Button, Select, Stack, Text } from '@mantine/core';
import { useElementStore } from '../features/elements/store';
import { AddPropertyForm, type AddProperty } from './AddPropertyForm';
import { ElementList } from './ElementList';
import { elementsWithout, highlightColors, propertyKeys } from './elementGroups';
import type { IfcElement } from './ifcElements';
import { isReadFromTheIfc, splitPropertyKey } from './propertySets';

const MISSING_COLOR = '#e03131';

export function PropertyCheck({
  elements,
  onAddProperty,
}: {
  elements: IfcElement[];
  onAddProperty: AddProperty;
}) {
  const classes = useMemo(() => [...new Set(elements.map((element) => element.ifcClass))].sort(), [elements]);
  const [ifcClass, setIfcClass] = useState<string | null>(null);
  const [key, setKey] = useState('');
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

  const exampleValue = elements.find((element) => element.properties[key.trim()])?.properties[key.trim()].value ?? '';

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
          <AddPropertyForm
            missing={missing}
            propertyKey={key.trim()}
            exampleValue={exampleValue}
            onAddProperty={onAddProperty}
          />
          <Button size="xs" variant="light" onClick={() => useElementStore.getState().isolateElements(missingIds)}>
            Show only these
          </Button>
          <ElementList key={`${ifcClass} ${key}`} elements={missing} />
        </>
      )}
    </Stack>
  );
}
