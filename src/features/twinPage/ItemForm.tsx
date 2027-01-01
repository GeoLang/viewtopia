import { Button, Group, Stack, Textarea, TextInput } from '@mantine/core';
import { changeItemTexts, findItem, replaceFile, type ItemTexts } from './catalogueEdits';
import { isFolder, type CatalogueItem, type FileSource } from './content';
import { UploadFileButton } from './UploadFileButton';
import { useTextEdits } from './useTextEdits';
import type { SavePage } from './useTwinDraft';

export const MARKDOWN_HINT = '**bold**, lists and [links](https://…)';

interface ItemFormProps {
  projectId: string;
  item: CatalogueItem;
  isSaving: boolean;
  save: SavePage;
  onRemove: () => void;
}

export function ItemForm({ projectId, item, isSaving, save, onRemove }: ItemFormProps) {
  const { inputProps, submit, isChanged } = useTextEdits<ItemTexts>({
    stored: item,
    storedIn: ({ catalogue }) => findItem(catalogue, item.id) ?? {},
    withEdits: (content, edits) => changeItemTexts(content, item.id, edits),
    save,
  });
  const name = inputProps('name');
  const fileSource = !isFolder(item) && item.source.kind === 'file' ? item.source : null;

  const replaceWith = async (source: FileSource, file: File) => {
    const { state } = await save((content) => replaceFile(content, item.id, source));
    if (state !== 'saved') throw new Error('The file was not replaced.');
    return `The file is ${file.name} now.`;
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Stack gap={6} p="xs" data-testid="item-form">
        <TextInput label="Name" {...name} />
        <Textarea label="Description" description={MARKDOWN_HINT} autosize minRows={2} maxRows={8} {...inputProps('description')} />
        {!isFolder(item) && <TextInput label="Credit" {...inputProps('credit')} />}
        {!isFolder(item) && <TextInput label="Licence" {...inputProps('licence')} />}
        {fileSource && (
          <UploadFileButton
            projectId={projectId}
            label="Replace file"
            formats={[fileSource.format]}
            onUploaded={replaceWith}
          />
        )}
        <Group gap="xs">
          <Button type="submit" size="xs" color="violet" disabled={!isChanged || !name.value?.trim()} loading={isSaving}>
            Save
          </Button>
          <Button size="xs" variant="subtle" color="red" disabled={isSaving} onClick={onRemove}>
            Remove
          </Button>
        </Group>
      </Stack>
    </form>
  );
}
