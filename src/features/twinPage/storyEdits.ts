import { EditConflict } from './catalogueEdits';
import type { Story, StoryStep, TwinPageContent } from './content';

export const addStory = (content: TwinPageContent, story: Story): TwinPageContent => ({ ...content, stories: [...content.stories, story] });

export const removeStory = (content: TwinPageContent, id: string): TwinPageContent => ({
  ...content,
  stories: content.stories.filter((story) => story.id !== id),
});

export function changeStory(content: TwinPageContent, id: string, change: (story: Story) => Story): TwinPageContent {
  if (!content.stories.some((story) => story.id === id)) throw new EditConflict('Another editor removed the story.');
  return { ...content, stories: content.stories.map((story) => (story.id === id ? change(story) : story)) };
}

function storyOfStep({ stories }: TwinPageContent, stepId: string): Story {
  const story = stories.find(({ steps }) => steps.some(({ id }) => id === stepId));
  if (!story) throw new EditConflict('Another editor removed the step.');
  return story;
}

export function removeStep(content: TwinPageContent, id: string): TwinPageContent {
  const { id: storyId, steps } = storyOfStep(content, id);
  if (steps.length === 1) throw new EditConflict('It is the only step of the story. Remove the story instead.');
  return changeStory(content, storyId, (story) => ({ ...story, steps: steps.filter((step) => step.id !== id) }));
}

export function moveStep(content: TwinPageContent, id: string, offset: -1 | 1): TwinPageContent {
  const { id: storyId, steps } = storyOfStep(content, id);
  const place = steps.findIndex((step) => step.id === id);
  if (!steps[place + offset]) return content;
  const moved = [...steps];
  [moved[place], moved[place + offset]] = [steps[place + offset], steps[place]];
  return changeStory(content, storyId, (story) => ({ ...story, steps: moved }));
}

export function changeStep(content: TwinPageContent, id: string, change: (step: StoryStep) => StoryStep): TwinPageContent {
  const { id: storyId, steps } = storyOfStep(content, id);
  return changeStory(content, storyId, (story) => ({ ...story, steps: steps.map((step) => (step.id === id ? change(step) : step)) }));
}
