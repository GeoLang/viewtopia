import { useState } from 'react';
import { Button, Stack, Text } from '@mantine/core';
import { ElementRowButton } from '../features/elements/ElementTree';
import { withMesh } from '../features/elements/elementService';
import { flyToElements } from '../features/elements/flyToElements';
import { useElementStore } from '../features/elements/store';
import type { IfcElement } from './ifcElements';

const ROWS_PER_PAGE = 100;

export function ElementList({
  elements,
  noteById,
}: {
  elements: IfcElement[];
  noteById?: ReadonlyMap<string, string>;
}) {
  const [shownCount, setShownCount] = useState(ROWS_PER_PAGE);
  const selected = useElementStore((state) => state.selected);
  const hidden = useElementStore((state) => state.hidden);

  const select = (element: IfcElement, additive: boolean) => {
    useElementStore.getState().selectElement(element.id, { additive, fromScene: false });
    if (withMesh([element]).length > 0) flyToElements([element]);
  };

  return (
    <Stack gap={0} data-testid="ifc-element-list">
      {elements.slice(0, shownCount).map((element) => (
        <Stack key={element.id} gap={0}>
          <ElementRowButton
            id={element.id}
            label={element.label ?? element.ifcClass}
            ifcClass={element.ifcClass}
            selected={selected.has(element.id)}
            hidden={hidden.has(element.id)}
            revealed={false}
            onSelect={(_id, additive) => select(element, additive)}
          />
          {noteById && (
            <Text size="xs" c="dimmed" pl="sm" style={{ overflowWrap: 'anywhere' }}>
              {noteById.get(element.id)}
            </Text>
          )}
        </Stack>
      ))}
      {elements.length > shownCount && (
        <Button size="compact-xs" variant="subtle" color="gray" onClick={() => setShownCount(shownCount + ROWS_PER_PAGE)}>
          Show more ({elements.length - shownCount} left)
        </Button>
      )}
    </Stack>
  );
}
