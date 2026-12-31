import { Button, Group, Stack, Textarea, TextInput } from '@mantine/core';
import { changeItemTexts, findItem, type ItemTexts } from './catalogueEdits';
import { isFolder, type CatalogueItem } from './content';
import { useTextEdits } from './useTextEdits';
import type { SavePage } from './useTwinDraft';

export const MARKDOWN_HINT = '**bold**, lists and [links](https://…)';

interface ItemFormProps {
  item: CatalogueItem;
  isSaving: boolean;
  save: SavePage;
  onRemove: () => void;
}

export function ItemForm({ item, isSaving, save, onRemove }: ItemFormProps) {
  const { inputProps, submit, isChanged } = useTextEdits<ItemTexts>({
    stored: item,
    storedIn: ({ catalogue }) => findItem(catalogue, item.id) ?? {},
    withEdits: (content, edits) => changeItemTexts(content, item.id, edits),
    save,
  });
  const name = inputProps('name');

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
