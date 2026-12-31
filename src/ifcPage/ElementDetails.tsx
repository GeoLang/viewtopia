import { useState, type ReactNode } from 'react';
import { Button, Group, Stack, Switch, Table, Text } from '@mantine/core';
import { IconBuilding } from '@tabler/icons-react';
import { PanelCard, PanelHeader } from '../components/PanelCard';
import { PropertyValueEditor } from '../features/elements/PropertyValueEditor';
import { useElementStore } from '../features/elements/store';
import type { OlderModel } from './CompareTab';
import type { IfcElement, IfcElements } from './ifcElements';
import { isReadFromTheIfc } from './propertySets';

type ChangeProperty = (element: IfcElement, key: string, value: string | number | boolean) => Promise<void>;

export function ElementFacts({
  element,
  onChangeProperty,
  children,
}: {
  element: IfcElement;
  onChangeProperty: ChangeProperty | null;
  children?: ReactNode;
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

export function ElementDetails({
  elements,
  older,
  onChangeProperty,
}: {
  elements: IfcElements;
  older: OlderModel | null;
  onChangeProperty: ChangeProperty;
}) {
  const focused = useElementStore((state) => state.focused);
  const [editing, setEditing] = useState(false);
  if (!focused) return null;
  const current = elements.byId.get(focused.id);
  const element = current ?? older?.model.elements.byId.get(focused.id);
  if (!element) return null;

  return (
    <PanelCard width={340} testId="ifc-element">
      <PanelHeader
        icon={<IconBuilding size={16} />}
        title={element.label || element.ifcClass}
        onClose={useElementStore.getState().clearSelection}
      />
      <Stack gap="xs" mah="55vh" style={{ overflowY: 'auto' }}>
        {!current && (
          <Text size="xs" c="red">
            Only in {older?.name}.
          </Text>
        )}
        <ElementFacts element={element} onChangeProperty={editing && current ? onChangeProperty : null}>
          <Switch
            size="xs"
            label="Edit properties, Enter saves"
            checked={editing}
            disabled={!current}
            onChange={(event) => setEditing(event.currentTarget.checked)}
          />
        </ElementFacts>
      </Stack>
    </PanelCard>
  );
}
