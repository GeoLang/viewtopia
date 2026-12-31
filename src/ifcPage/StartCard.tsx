import { useEffect, useState } from 'react';
import { ActionIcon, Anchor, Button, Divider, Group, SimpleGrid, Stack, Text, UnstyledButton } from '@mantine/core';
import { IconTrash, IconUpload } from '@tabler/icons-react';
import { GUIDED_STARTS, type GuidedStart } from './sampleModels';
import { deleteSavedModel, listSavedModels, type SavedModel } from './savedModels';

const BYTES_PER_MEGABYTE = 1e6;

function savedDescription({ bytes, savedAt, edits }: SavedModel): string {
  const size = `${(bytes / BYTES_PER_MEGABYTE).toFixed(1)} MB`;
  const edited = edits.length === 0 ? [] : [edits.length === 1 ? '1 edit' : `${edits.length} edits`];
  return [size, ...edited, new Date(savedAt).toLocaleString()].join(', ');
}

export function SavedModels({ onOpen }: { onOpen: (saved: SavedModel) => void }) {
  const [models, setModels] = useState<SavedModel[]>([]);
  const [failure, setFailure] = useState<string | null>(null);

  const list = () => {
    listSavedModels()
      .then(setModels)
      .catch((reason: unknown) => setFailure(`Saved models cannot be listed: ${String(reason)}`));
  };
  useEffect(list, []);

  if (failure) {
    return (
      <Text size="xs" c="dimmed">
        {failure}
      </Text>
    );
  }
  if (models.length === 0) return null;
  return (
    <Stack gap={4} w="100%" ta="left" data-testid="ifc-saved">
      <Divider label="Saved in this browser" labelPosition="center" />
      {models.map((model) => (
        <Group key={model.key} gap="xs" wrap="nowrap">
          <UnstyledButton flex={1} miw={0} onClick={() => onOpen(model)}>
            <Text size="sm" truncate="end">
              {model.name}
            </Text>
            <Text size="xs" c="dimmed">
              {savedDescription(model)}
            </Text>
          </UnstyledButton>
          <ActionIcon
            variant="subtle"
            color="gray"
            aria-label={`Delete ${model.name}`}
            onClick={() => {
              deleteSavedModel(model.key)
                .then(list)
                .catch((reason: unknown) => setFailure(`${model.name} cannot be deleted: ${String(reason)}`));
            }}
          >
            <IconTrash size={14} />
          </ActionIcon>
        </Group>
      ))}
    </Stack>
  );
}

export function StartCard({
  failure,
  onOpenSample,
  onOpenSaved,
}: {
  failure: string | null;
  onOpenSample: (guidedStart: GuidedStart | null) => void;
  onOpenSaved: (saved: SavedModel) => void;
}) {
  return (
    <Stack align="center" gap="sm" ta="center">
      <IconUpload size={40} color="var(--mantine-color-violet-4)" />
      <Text fw={600}>Drop an IFC file here</Text>
      <Text size="sm" c="dimmed">
        The file is read in this browser tab and is not uploaded.
      </Text>
      {failure && (
        <Text size="sm" c="red" data-testid="ifc-failure">
          {failure}
        </Text>
      )}
      <Button variant="light" onClick={() => onOpenSample(null)}>
        Open a sample house
      </Button>
      <SimpleGrid cols={2} spacing="xs" w="100%" data-testid="ifc-guided-starts">
        {GUIDED_STARTS.map(({ start, label }) => (
          <Button
            key={start}
            size="xs"
            variant="default"
            h="auto"
            py={6}
            styles={{ label: { whiteSpace: 'normal' } }}
            onClick={() => onOpenSample(start)}
          >
            {label}
          </Button>
        ))}
      </SimpleGrid>
      <Text size="xs" c="dimmed">
        Duplex Apartment,{' '}
        <Anchor href="https://github.com/buildingsmart-community/Community-Sample-Test-Files" size="xs">
          buildingSMART community samples
        </Anchor>
        , CC BY 4.0
      </Text>
      <SavedModels onOpen={onOpenSaved} />
    </Stack>
  );
}
