import { useState, type ReactNode } from 'react';
import { Button, Group, Stack, Switch, Table, Text } from '@mantine/core';
import { IconBuilding } from '@tabler/icons-react';
import { PanelCard, PanelHeader } from '../components/PanelCard';
import { PropertyValueEditor } from '../features/elements/PropertyValueEditor';
import { useElementStore } from '../features/elements/store';
import type { OlderModelState } from './CompareTab';
import type { IfcElement, IfcElements } from './ifcElements';
import { isReadFromTheIfc } from './propertySets';

type ChangeProperty = (element: IfcElement, key: string, value: string | number | boolean) => Promise<void>;

function ElementFacts({
  element,
  onChangeProperty,
  children,
}: {
  element: IfcElement;
  onChangeProperty: ChangeProperty | null;
  children: ReactNode;
}) {
  const selected = useElementStore((state) => state.selected);
  const { hideElements, isolateElements, clearSelection } = useElementStore.getState();

  return (
    <>
      <Group gap="xs" grow>
        <Button
          size="xs"
          variant="light"
          disabled={selected.size === 0}
          onClick={() => {
            hideElements(selected);
            clearSelection();
          }}
        >
          Hide
        </Button>
        <Button size="xs" variant="light" disabled={selected.size === 0} onClick={() => isolateElements(selected)}>
          Show only this
        </Button>
      </Group>
      {selected.size > 1 && (
        <Text size="xs" c="dimmed">
          {selected.size} elements are selected. These are the details of the last one.
        </Text>
      )}
      {children}
      <Table fz="xs" verticalSpacing={4} styles={{ td: { wordBreak: 'break-word' } }}>
        <Table.Tbody>
          {[
            { key: 'Class', value: element.ifcClass },
            { key: 'Storey', value: element.storey },
            { key: 'GlobalId', value: element.id },
          ]
            .filter(({ value }) => value)
            .map(({ key, value }) => (
              <Table.Tr key={key}>
                <Table.Td c="dimmed" w="45%">
                  {key}
                </Table.Td>
                <Table.Td>{value}</Table.Td>
              </Table.Tr>
            ))}
          {Object.entries(element.properties).map(([key, property]) => (
            <Table.Tr key={`${element.id} ${key}`}>
              <Table.Td c="dimmed" w="45%">
                {key}
              </Table.Td>
              <Table.Td>
                {onChangeProperty && isReadFromTheIfc(key) ? (
                  <PropertyValueEditor
                    name={key}
                    propertyKey={key}
                    property={property}
                    onSave={(_key, value) => onChangeProperty(element, key, value)}
                  />
                ) : (
                  property.displayValue
                )}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </>
  );
}

export function shownElementOf(elements: IfcElements, older: OlderModelState, id: string) {
  const current = elements.byId.get(id);
  if (current) return { element: current, onlyInOlder: null };
  if (older.kind !== 'open') return null;
  const element = older.older.model.elements.byId.get(id);
  return element ? { element, onlyInOlder: older.older.name } : null;
}

export function EditableElement({
  element,
  onlyInOlder,
  editing,
  onEditing,
  onChangeProperty,
}: {
  element: IfcElement;
  onlyInOlder: string | null;
  editing: boolean;
  onEditing: (editing: boolean) => void;
  onChangeProperty: ChangeProperty;
}) {
  return (
    <>
      {onlyInOlder !== null && (
        <Text size="xs" c="red">
          Only in {onlyInOlder}.
        </Text>
      )}
      <ElementFacts element={element} onChangeProperty={editing && onlyInOlder === null ? onChangeProperty : null}>
        <Switch
          size="xs"
          label="Edit properties, Enter saves"
          checked={editing}
          disabled={onlyInOlder !== null}
          onChange={(event) => onEditing(event.currentTarget.checked)}
        />
      </ElementFacts>
    </>
  );
}

export function ElementDetails({
  elements,
  older,
  onChangeProperty,
}: {
  elements: IfcElements;
  older: OlderModelState;
  onChangeProperty: ChangeProperty;
}) {
  const focused = useElementStore((state) => state.focused);
  const [editing, setEditing] = useState(false);
  const shown = focused && shownElementOf(elements, older, focused.id);
  if (!shown) return null;

  return (
    <PanelCard width={340} testId="ifc-element">
      <PanelHeader
        icon={<IconBuilding size={16} />}
        title={shown.element.label || shown.element.ifcClass}
        onClose={useElementStore.getState().clearSelection}
      />
      <Stack gap="xs" mah="55vh" style={{ overflowY: 'auto' }}>
        <EditableElement {...shown} editing={editing} onEditing={setEditing} onChangeProperty={onChangeProperty} />
      </Stack>
    </PanelCard>
  );
}
