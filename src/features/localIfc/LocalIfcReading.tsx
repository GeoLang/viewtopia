import { Button, Paper, Stack } from '@mantine/core';
import { ReadingBar } from '../../ifcPage/ReadingBar';
import { useLocalIfcStore } from './localIfc';

// WindowDropZone covers the page at 600 until the dropped files are read
const ABOVE_DROP_ZONE = 601;

export function LocalIfcReading() {
  const readings = useLocalIfcStore((state) => state.readings);
  if (readings.length === 0) return null;
  return (
    <Paper
      withBorder
      p="md"
      w={400}
      maw="90vw"
      style={{ position: 'fixed', top: '20vh', left: '50%', transform: 'translateX(-50%)', zIndex: ABOVE_DROP_ZONE }}
    >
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
    </Paper>
  );
}
