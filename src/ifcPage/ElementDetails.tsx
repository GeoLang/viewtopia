import { useState } from 'react';
import { Button, Group, Stack, Switch, Table, Text } from '@mantine/core';
import { IconBuilding } from '@tabler/icons-react';
import { PanelCard, PanelHeader } from '../components/PanelCard';
import { PropertyValueEditor } from '../features/elements/PropertyValueEditor';
import { useElementStore } from '../features/elements/store';
import type { IfcElement, IfcElements } from './ifcElements';
import { isReadFromTheIfc } from './propertySets';

export function ElementDetails({
  elements,
  onChangeProperty,
}: {
  elements: IfcElements;
  onChangeProperty: (element: IfcElement, key: string, value: string | number | boolean) => Promise<void>;
}) {
  const selected = useElementStore((state) => state.selected);
  const focused = useElementStore((state) => state.focused);
  const [editing, setEditing] = useState(false);
  const { hideElements, isolateElements, clearSelection } = useElementStore.getState();
  const element = focused ? elements.byId.get(focused.id) : undefined;
  if (!element) return null;

  return (
    <PanelCard width={340} testId="ifc-element">
      <PanelHeader icon={<IconBuilding size={16} />} title={element.label || element.ifcClass} onClose={clearSelection} />
      <Stack gap="xs" mah="55vh" style={{ overflowY: 'auto' }}>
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
        <Switch
          size="xs"
          label="Edit properties, Enter saves"
          checked={editing}
          onChange={(event) => setEditing(event.currentTarget.checked)}
        />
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
                  {editing && isReadFromTheIfc(key) ? (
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
      </Stack>
    </PanelCard>
  );
}
