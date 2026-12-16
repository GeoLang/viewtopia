import { useEffect, useMemo, useState } from 'react';
import { Button, ColorSwatch, Group, Select, Stack, Switch, Table, Text, UnstyledButton } from '@mantine/core';
import { IconDownload } from '@tabler/icons-react';
import { downloadFile } from '../features/spacetime/analysis/export';
import { useElementStore } from '../features/elements/store';
import {
  CLASS_KEY,
  STOREY_KEY,
  colorsOf,
  groupElementsBy,
  groupsCsv,
  numericPropertyKeys,
  propertyKeys,
  unitsOf,
} from './elementGroups';
import type { IfcElement } from './ifcElements';

const GROUPS_SHOWN = 200;

export interface Grouping {
  groupBy: string;
  sumKey: string | null;
}

export function CountTab({ elements, firstGrouping }: { elements: IfcElement[]; firstGrouping: Grouping }) {
  const [groupBy, setGroupBy] = useState(firstGrouping.groupBy);
  const [sumKey, setSumKey] = useState(firstGrouping.sumKey);
  const [colored, setColored] = useState(true);
  const keys = useMemo(() => [CLASS_KEY, STOREY_KEY, ...propertyKeys(elements)], [elements]);
  const numericKeys = useMemo(() => numericPropertyKeys(elements), [elements]);
  const groups = useMemo(() => groupElementsBy(elements, { groupBy, sumKey }), [elements, groupBy, sumKey]);
  const units = useMemo(() => (sumKey === null ? null : unitsOf(elements, sumKey)), [elements, sumKey]);

  useEffect(() => {
    useElementStore.getState().setColorById(colored ? colorsOf(groups) : null);
  }, [groups, colored]);

  return (
    <Stack gap="xs">
      <Select
        size="xs"
        label="Group by"
        searchable
        allowDeselect={false}
        data={keys}
        value={groupBy}
        onChange={(key) => setGroupBy(key ?? CLASS_KEY)}
      />
      <Select size="xs" label="Add up" placeholder="Count only" searchable clearable data={numericKeys} value={sumKey} onChange={setSumKey} />
      <Group justify="space-between">
        <Switch
          size="xs"
          label="Colour the model"
          checked={colored}
          onChange={(event) => setColored(event.currentTarget.checked)}
        />
        <Button
          size="compact-xs"
          variant="light"
          leftSection={<IconDownload size={12} />}
          onClick={() => downloadFile(groupsCsv(groups, { groupBy, sumKey, units }), 'element-counts.csv', 'text/csv')}
        >
          CSV
        </Button>
      </Group>
      <Table fz="xs" verticalSpacing={2} styles={{ td: { wordBreak: 'break-word' } }} data-testid="ifc-counts">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{groupBy}</Table.Th>
            <Table.Th ta="right">Count</Table.Th>
            {sumKey !== null && <Table.Th ta="right">{units ?? 'Sum'}</Table.Th>}
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {groups.slice(0, GROUPS_SHOWN).map(({ value, color, elements: members, sum }) => (
            <Table.Tr key={value}>
              <Table.Td>
                <UnstyledButton
                  fz="xs"
                  onClick={() => useElementStore.getState().isolateElements(members.map((element) => element.id))}
                >
                  <Group gap={6} wrap="nowrap">
                    {colored && <ColorSwatch color={color} size={10} style={{ flexShrink: 0 }} />}
                    {value}
                  </Group>
                </UnstyledButton>
              </Table.Td>
              <Table.Td ta="right">{members.length}</Table.Td>
              {sum !== null && (
                <Table.Td ta="right" style={{ whiteSpace: 'nowrap' }}>
                  {sum.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </Table.Td>
              )}
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {groups.length > GROUPS_SHOWN && (
        <Text size="xs" c="dimmed">
          {groups.length - GROUPS_SHOWN} more are in the CSV.
        </Text>
      )}
    </Stack>
  );
}
