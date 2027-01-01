import { useState } from 'react';
import { ActionIcon, Button, Group, MultiSelect, Stack, Text, Textarea, TextInput, UnstyledButton } from '@mantine/core';
import { IconArrowDown, IconArrowUp, IconChevronDown, IconChevronRight, IconPlus } from '@tabler/icons-react';
import { PanelEmptyState } from '../../components/PanelStates';
import { randomUuid } from '../../lib/randomUuid';
import { loadStorySteps } from '../../lib/storyPresenter';
import { withChangedTexts } from './catalogueEdits';
import { entriesIn, isLayerEntry, type CatalogueView, type Story, type StoryStep, type TwinPageContent } from './content';
import { MARKDOWN_HINT } from './ItemForm';
import { currentView } from './savedViews';
import { addStory, changeStep, changeStory, moveStep, removeStep, removeStory } from './storyEdits';
import { StepProgress, useStepOnMap } from './StoryPlayer';
import { useTextEdits } from './useTextEdits';
import type { SavePage } from './useTwinDraft';

interface StoriesTabProps {
  content: TwinPageContent;
  isSaving: boolean;
  save: SavePage;
}

const stepWithCurrentView = (content: TwinPageContent, title: string): StoryStep => ({
  id: randomUuid(),
  title,
  text: '',
  notes: '',
  ...currentView(content),
});

function StepForm({ step, isOnlyStep, content, isSaving, save }: StoriesTabProps & { step: StoryStep; isOnlyStep: boolean }) {
  const { shown, show } = useStepOnMap(content);
  const { inputProps, submit, isChanged } = useTextEdits<Pick<StoryStep, 'title' | 'text' | 'notes'>>({
    stored: step,
    storedIn: ({ stories }) => stories.flatMap(({ steps }) => steps).find(({ id }) => id === step.id) ?? {},
    withEdits: (page, edits) => changeStep(page, step.id, (newest) => withChangedTexts<StoryStep>(newest, edits)),
    save,
  });
  const title = inputProps('title');
  const layers = entriesIn(content.catalogue).filter(isLayerEntry);

  const change = (changes: Partial<CatalogueView>) =>
    void save((page) => changeStep(page, step.id, (newest) => ({ ...newest, ...changes })));

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Stack gap={6} p="xs" data-testid="step-form">
        <TextInput label="Title" {...title} />
        <Textarea label="Text" description={MARKDOWN_HINT} autosize minRows={2} maxRows={8} {...inputProps('text')} />
        <Textarea label="Speaker notes" description="Only editors can read them. They are not published." autosize minRows={2} maxRows={8} {...inputProps('notes')} />
        <MultiSelect
          size="xs"
          label="Layers of the catalogue that are on"
          data={layers.map(({ id, name }) => ({ value: id, label: name }))}
          value={step.entries}
          onChange={(entries) => change({ entries })}
          searchable
          nothingFoundMessage="No layer of the catalogue matches."
        />
        <Group gap="xs">
          <Button size="xs" variant="default" onClick={() => void show(step)}>
            Show on the map
          </Button>
          <Button size="xs" variant="default" disabled={isSaving} onClick={() => change(currentView(content))}>
            Use the current view
          </Button>
        </Group>
        {shown && <StepProgress problems={shown.problems} />}
        <Group gap="xs">
          <Button type="submit" size="xs" color="violet" disabled={!isChanged || !title.value.trim()} loading={isSaving}>
            Save
          </Button>
          <Button size="xs" variant="subtle" color="red" disabled={isSaving || isOnlyStep} onClick={() => void save((page) => removeStep(page, step.id))}>
            Remove step
          </Button>
        </Group>
      </Stack>
    </form>
  );
}

function StoryForm({ story, content, isSaving, save }: StoriesTabProps & { story: Story }) {
  const [openStepId, setOpenStepId] = useState<string | null>(null);
  const { steps } = story;
  const { inputProps, submit, isChanged } = useTextEdits<Pick<Story, 'title'>>({
    stored: story,
    storedIn: ({ stories }) => stories.find(({ id }) => id === story.id) ?? {},
    withEdits: (page, edits) => changeStory(page, story.id, (newest) => withChangedTexts<Story>(newest, edits)),
    save,
  });
  const title = inputProps('title');

  const addStep = async () => {
    const step = stepWithCurrentView(content, `Step ${steps.length + 1}`);
    const { state } = await save((page) => changeStory(page, story.id, (newest) => ({ ...newest, steps: [...newest.steps, step] })));
    if (state === 'saved') setOpenStepId(step.id);
  };

  return (
    <Stack gap={6} pl="md" pb="xs" data-testid="story-form">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Group gap="xs" align="end" wrap="nowrap">
          <TextInput label="Title of the story" flex={1} {...title} />
          <Button type="submit" size="xs" color="violet" disabled={!isChanged || !title.value.trim()} loading={isSaving}>
            Save
          </Button>
        </Group>
      </form>
      {steps.map((step, index) => (
        <div key={step.id}>
          <Group gap={4} wrap="nowrap">
            <UnstyledButton
              flex={1}
              miw={0}
              py={4}
              aria-expanded={step.id === openStepId}
              onClick={() => setOpenStepId(step.id === openStepId ? null : step.id)}
            >
              <Text size="sm" truncate>
                {index + 1}. {step.title}
              </Text>
            </UnstyledButton>
            <ActionIcon
              size="sm"
              variant="subtle"
              color="gray"
              aria-label={`Move ${step.title} up`}
              disabled={isSaving || index === 0}
              onClick={() => void save((page) => moveStep(page, step.id, -1))}
            >
              <IconArrowUp size={14} />
            </ActionIcon>
            <ActionIcon
              size="sm"
              variant="subtle"
              color="gray"
              aria-label={`Move ${step.title} down`}
              disabled={isSaving || index === steps.length - 1}
              onClick={() => void save((page) => moveStep(page, step.id, 1))}
            >
              <IconArrowDown size={14} />
            </ActionIcon>
          </Group>
          {step.id === openStepId && <StepForm step={step} isOnlyStep={steps.length === 1} content={content} isSaving={isSaving} save={save} />}
        </div>
      ))}
      <Group gap="xs">
        <Button size="xs" variant="default" leftSection={<IconPlus size={14} />} disabled={isSaving} onClick={() => void addStep()}>
          Add a step with the current view
        </Button>
        <Button size="xs" variant="subtle" color="red" disabled={isSaving} onClick={() => void save((page) => removeStory(page, story.id))}>
          Remove story
        </Button>
      </Group>
    </Stack>
  );
}

export function StoriesTab({ content, isSaving, save }: StoriesTabProps) {
  const [openStoryId, setOpenStoryId] = useState<string | null>(null);
  const { stories } = content;
  const stepsOfPanel = loadStorySteps();

  const add = async (steps: StoryStep[]) => {
    const story = { id: randomUuid(), title: 'New story', steps };
    if ((await save((page) => addStory(page, story))).state === 'saved') setOpenStoryId(story.id);
  };
  const copyFromPanel = () => {
    const { entries } = currentView(content);
    void add(
      stepsOfPanel.map(({ title, description, notes = '', camera }) => ({
        id: randomUuid(),
        title,
        text: description,
        notes,
        renderer: 'cesium',
        camera,
        entries,
      })),
    );
  };

  return (
    <Stack gap="xs">
      <Text size="xs" c="dimmed">
        A new step has the current view and the layers of the catalogue that are on the map.
      </Text>
      <Group gap="xs">
        <Button size="xs" variant="default" leftSection={<IconPlus size={14} />} disabled={isSaving} onClick={() => void add([stepWithCurrentView(content, 'Step 1')])}>
          New story
        </Button>
        {stepsOfPanel.length > 0 && (
          <Button size="xs" variant="default" disabled={isSaving} onClick={copyFromPanel}>
            Copy from the Stories panel
          </Button>
        )}
      </Group>
      {stories.length === 0 && <PanelEmptyState message="There are no stories yet." />}
      {stories.map((story) => {
        const isOpen = story.id === openStoryId;
        const Chevron = isOpen ? IconChevronDown : IconChevronRight;
        return (
          <div key={story.id}>
            <UnstyledButton w="100%" py={4} aria-expanded={isOpen} onClick={() => setOpenStoryId(isOpen ? null : story.id)}>
              <Group gap={4} wrap="nowrap">
                <Chevron size={14} style={{ flexShrink: 0 }} />
                <Text size="sm" fw={600} style={{ overflowWrap: 'anywhere' }}>
                  {story.title}
                </Text>
              </Group>
            </UnstyledButton>
            {isOpen && <StoryForm story={story} content={content} isSaving={isSaving} save={save} />}
          </div>
        );
      })}
    </Stack>
  );
}
