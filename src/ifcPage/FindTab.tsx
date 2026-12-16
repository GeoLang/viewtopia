import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Button, Group, Select, Stack, Text, TextInput } from '@mantine/core';
import { useElementStore } from '../features/elements/store';
import { ElementList } from './ElementList';
import { highlightColors, matchingElements } from './elementGroups';
import type { IfcElement } from './ifcElements';

const FOUND_COLOR = '#4c6ef5';

function distinct(values: (string | null)[]): string[] {
  return [...new Set(values.filter((value) => value !== null))].sort();
}

export function FindTab({ elements }: { elements: IfcElement[] }) {
  const [text, setText] = useState('');
  const [ifcClass, setIfcClass] = useState<string | null>(null);
  const [storey, setStorey] = useState<string | null>(null);
  const searchedText = useDeferredValue(text);
  const classes = useMemo(() => distinct(elements.map((element) => element.ifcClass)), [elements]);
  const storeys = useMemo(() => distinct(elements.map((element) => element.storey)), [elements]);
  const found = useMemo(
    () => matchingElements(elements, { text: searchedText, ifcClass, storey }),
    [elements, searchedText, ifcClass, storey],
  );
  const ids = found.map((element) => element.id);

  useEffect(() => {
    useElementStore
      .getState()
      .setColorById(found.length === elements.length ? null : highlightColors(elements, found, FOUND_COLOR));
  }, [elements, found]);

  return (
    <Stack gap="xs">
      <TextInput
        size="xs"
        label="Name, id or property value"
        value={text}
        onChange={(event) => setText(event.currentTarget.value)}
      />
      <Group gap="xs" grow>
        <Select size="xs" label="Class" clearable searchable data={classes} value={ifcClass} onChange={setIfcClass} />
        <Select size="xs" label="Storey" clearable searchable data={storeys} value={storey} onChange={setStorey} />
      </Group>
      <Text size="xs" data-testid="ifc-found">
        {found.length} of {elements.length} elements
      </Text>
      <Group gap="xs" grow>
        <Button
          size="xs"
          variant="light"
          disabled={found.length === 0}
          onClick={() => useElementStore.getState().selectElements(ids)}
        >
          Select all
        </Button>
        <Button
          size="xs"
          variant="light"
          disabled={found.length === 0}
          onClick={() => useElementStore.getState().isolateElements(ids)}
        >
          Show only these
        </Button>
      </Group>
      <ElementList key={`${searchedText} ${ifcClass} ${storey}`} elements={found} />
    </Stack>
  );
}
