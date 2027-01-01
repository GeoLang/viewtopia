import { useState } from 'react';
import { Box, Button, Stack, Text } from '@mantine/core';
import { IconPlayerPlay } from '@tabler/icons-react';
import { StoryNavigation } from '../../components/StoryNavigation';
import type { Story, StoryStep, TwinPageContent } from './content';
import { MarkdownText } from './MarkdownText';
import { SOME_LAYERS_NOT_AVAILABLE } from './notAvailableText';
import { showStep } from './savedViews';

interface ShownStep {
  step: StoryStep;
  // null while the layers are loading
  problems: string[] | null;
}

export function useStepOnMap(content: TwinPageContent) {
  const [shown, setShown] = useState<ShownStep | null>(null);
  const show = async (step: StoryStep) => {
    setShown({ step, problems: null });
    const problems = await showStep(content, step);
    setShown((newest) => (newest?.step === step ? { step, problems } : newest));
  };
  return { shown, show };
}

export function StepProgress({ problems }: Pick<ShownStep, 'problems'>) {
  if (!problems) {
    return (
      <Text size="xs" c="dimmed">
        Loading layers…
      </Text>
    );
  }
  if (problems.length === 0) return null;
  return (
    <Box data-testid="step-problems">
      <Text size="xs" c="orange">
        {SOME_LAYERS_NOT_AVAILABLE}.
      </Text>
      {problems.map((problem) => (
        <Text key={problem} size="xs" c="orange">
          {problem}
        </Text>
      ))}
    </Box>
  );
}

export function StoryList({ stories, onPlay }: { stories: Story[]; onPlay: (story: Story) => void }) {
  if (stories.length === 0) return null;
  return (
    <Stack component="section" aria-label="Stories" gap={6} mb="sm">
      <Text fw={600} size="sm">
        Stories
      </Text>
      {stories.map((story) => (
        <Button key={story.id} size="xs" variant="light" color="violet" justify="start" leftSection={<IconPlayerPlay size={14} />} onClick={() => onPlay(story)}>
          {story.title}
        </Button>
      ))}
    </Stack>
  );
}

interface StoryPlayerProps {
  story: Story;
  shown: ShownStep;
  onGoTo: (step: StoryStep) => void;
}

export function StoryPlayer({ story: { title, steps }, shown: { step, problems }, onGoTo }: StoryPlayerProps) {
  const index = steps.indexOf(step);
  return (
    <Stack gap="xs">
      <Box pos="sticky" top={0} pb={4} bg="dark.7" style={{ zIndex: 1 }}>
        <StoryNavigation index={index} stepCount={steps.length} onGoTo={(place) => onGoTo(steps[place])} />
      </Box>
      <Box aria-live="polite">
        <Text size="xs" c="dimmed" data-testid="story-position">
          {title}, step {index + 1} of {steps.length}
        </Text>
        <Text component="h2" fw={600} size="sm">
          {step.title}
        </Text>
        <MarkdownText text={step.text} />
        <StepProgress problems={problems} />
      </Box>
    </Stack>
  );
}
