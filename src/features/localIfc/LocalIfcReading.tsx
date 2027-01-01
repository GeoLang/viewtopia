import { Button, Stack } from '@mantine/core';
import { ReadingCard } from '../../components/ReadingCard';
import { ReadingBar } from '../../ifcPage/ReadingBar';
import { useLocalIfcStore } from './localIfc';

export function LocalIfcReading() {
  const readings = useLocalIfcStore((state) => state.readings);
  if (readings.length === 0) return null;
  return (
    <ReadingCard>
      <Stack>
        {readings.map(({ savedKey, name, progress, stop }) => (
          <Stack key={savedKey} gap="xs">
            <ReadingBar name={name} progress={progress} />
            <Button size="compact-xs" variant="subtle" color="gray" aria-label={`Stop reading ${name}`} onClick={stop}>
              Stop
            </Button>
          </Stack>
        ))}
      </Stack>
    </ReadingCard>
  );
}
