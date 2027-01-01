import { useState } from 'react';
import { Button, Group, Stack, Text, Textarea, TextInput } from '@mantine/core';
import { IconCurrentLocation } from '@tabler/icons-react';
import { changePageTexts, type PageTexts } from './catalogueEdits';
import type { TwinPageContent } from './content';
import { MARKDOWN_HINT } from './ItemForm';
import { LogoField } from './LogoField';
import { currentStartView } from './savedViews';
import { useTextEdits } from './useTextEdits';
import type { SavePage } from './useTwinDraft';

const counted = (count: number) => (count === 1 ? '1 entry' : `${count} entries`);

interface PageTabProps {
  projectId: string;
  content: TwinPageContent;
  isSaving: boolean;
  save: SavePage;
}

export function PageTab({ projectId, content, isSaving, save }: PageTabProps) {
  const [problem, setProblem] = useState<string | null>(null);
  const { start } = content;
  const { inputProps, submit, isChanged } = useTextEdits<PageTexts>({
    stored: content,
    storedIn: (newest) => newest,
    withEdits: changePageTexts,
    save,
  });

  const saveCurrentView = () => {
    setProblem(null);
    try {
      const view = currentStartView(content);
      void save((page) => ({ ...page, start: view }));
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure));
    }
  };

  return (
    <Stack gap="xs">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Stack gap="xs">
          <TextInput label="Organisation" {...inputProps('organisation')} />
          <TextInput label="Title" {...inputProps('title')} />
          <Textarea label="Introduction" description={MARKDOWN_HINT} autosize minRows={3} maxRows={12} {...inputProps('introduction')} />
          <Group>
            <Button type="submit" size="xs" color="violet" disabled={!isChanged} loading={isSaving}>
              Save
            </Button>
          </Group>
        </Stack>
      </form>
      <LogoField projectId={projectId} logo={content.logo} isSaving={isSaving} save={save} />
      <Text size="xs" c="dimmed" data-testid="start-view">
        {start
          ? `The start view is at ${start.camera.lat.toFixed(4)}, ${start.camera.lng.toFixed(4)}, with ${counted(start.entries.length)} of the catalogue on the map.`
          : 'There is no start view yet.'}
      </Text>
      <Button size="xs" variant="default" leftSection={<IconCurrentLocation size={14} />} disabled={isSaving} onClick={saveCurrentView}>
        Use the current view as the start view
      </Button>
      {problem && (
        <Text size="xs" c="red">
          {problem}
        </Text>
      )}
    </Stack>
  );
}
