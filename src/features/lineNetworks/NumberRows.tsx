import { Group, Text } from '@mantine/core';

export function NumberRows({ rows }: { rows: [string, string][] }) {
  return rows.map(([label, value]) => (
    <Group key={label} justify="space-between" gap="xs" wrap="nowrap">
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text size="xs">{value}</Text>
    </Group>
  ));
}
