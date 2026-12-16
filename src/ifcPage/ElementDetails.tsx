import { Button, Group, Stack, Table, Text } from '@mantine/core';
import { IconBuilding } from '@tabler/icons-react';
import { PanelCard, PanelHeader } from '../components/PanelCard';
import { useElementStore } from '../features/elements/store';
import type { IfcElement } from './readIfc';

export function ElementDetails({ elements }: { elements: ReadonlyMap<string, IfcElement> }) {
  const selected = useElementStore((state) => state.selected);
  const focused = useElementStore((state) => state.focused);
  const { hideElements, isolateElements, clearSelection } = useElementStore.getState();
  if (selected.size === 0 || !focused) return null;
  const element = elements.get(focused.id);

  return (
    <PanelCard width={340} anchor="left" maxHeight="calc(100vh - 120px)" testId="ifc-element">
      <PanelHeader
        icon={<IconBuilding size={16} />}
        title={element?.name || element?.class || focused.id}
        onClose={clearSelection}
      />
      <Stack gap="xs">
        <Group gap="xs" grow>
          <Button
            size="xs"
            variant="light"
            onClick={() => {
              hideElements(selected);
              clearSelection();
            }}
          >
            Hide
          </Button>
          <Button size="xs" variant="light" onClick={() => isolateElements(selected)}>
            Show only this
          </Button>
        </Group>
        {selected.size > 1 && (
          <Text size="xs" c="dimmed">
            {selected.size} elements are selected. These are the details of the last one.
          </Text>
        )}
        <Table fz="xs" verticalSpacing={4} styles={{ td: { wordBreak: 'break-word' } }}>
          <Table.Tbody>
            {[
              { key: 'Class', value: element?.class },
              { key: 'Storey', value: element?.storey },
              { key: 'GlobalId', value: focused.id },
              ...(element?.properties ?? []),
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
          </Table.Tbody>
        </Table>
      </Stack>
    </PanelCard>
  );
}
