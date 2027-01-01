import { Button, Group, Progress, Stack, Text } from '@mantine/core';

export interface Reading {
  name: string;
  // null while the tiles are made
  fractionRead: number | null;
}

export function ScanReading({ name, fractionRead, onCancel }: Reading & { onCancel: () => void }) {
  const step = fractionRead === null ? 'Step 2 of 2: preparing the view' : 'Step 1 of 2: reading points';
  return (
    <Stack gap="xs" data-testid="scan-reading">
      <Text fw={600} truncate="end">
        {name}
      </Text>
      <Progress
        value={fractionRead === null ? 100 : fractionRead * 100}
        animated={fractionRead === null}
        aria-label={step}
      />
      <Group justify="space-between">
        <Text size="xs" c="dimmed">
          {step}
        </Text>
        <Button size="compact-xs" variant="subtle" color="gray" onClick={onCancel}>
          Cancel
        </Button>
      </Group>
    </Stack>
  );
}
