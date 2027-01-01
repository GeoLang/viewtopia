import { Button, Group } from '@mantine/core';
import { IconPlayerTrackNext, IconPlayerTrackPrev } from '@tabler/icons-react';

interface StoryNavigationProps {
  index: number;
  stepCount: number;
  onGoTo: (index: number) => void;
}

export function StoryNavigation({ index, stepCount, onGoTo }: StoryNavigationProps) {
  return (
    <Group gap="xs">
      <Button
        variant="light"
        color="violet"
        leftSection={<IconPlayerTrackPrev size={16} />}
        onClick={() => onGoTo(index - 1)}
        disabled={index <= 0}
        data-testid="story-back"
        flex={1}
      >
        Back
      </Button>
      <Button
        variant="light"
        color="violet"
        leftSection={<IconPlayerTrackNext size={16} />}
        onClick={() => onGoTo(index + 1)}
        disabled={index >= stepCount - 1}
        data-testid="story-next"
        flex={1}
      >
        Next
      </Button>
    </Group>
  );
}
