import { Group, Progress, Stack, Text } from '@mantine/core';
import type { ReadingProgress } from './readIfc';

const STEP_LABELS: Record<ReadingProgress['step'], string> = {
  shapes: 'Step 1 of 3: reading shapes',
  properties: 'Step 2 of 3: reading properties',
  tiles: 'Step 3 of 3: preparing the model',
};

export function ReadingBar({ name, progress }: { name: string; progress: ReadingProgress | null }) {
  const fractionDone = progress?.fractionDone ?? null;
  const percent = fractionDone === null ? 100 : Math.round(fractionDone * 100);
  const label = progress ? STEP_LABELS[progress.step] : 'Starting the reader';
  return (
    <Stack gap="xs" data-testid="ifc-reading">
      <Text fw={600} truncate="end">
        {name}
      </Text>
      <Progress value={percent} animated={fractionDone === null} size="lg" aria-label={label} />
      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          {label}
        </Text>
        {fractionDone !== null && <Text size="sm">{percent}%</Text>}
      </Group>
    </Stack>
  );
}
