import { Button, Stack, Text } from '@mantine/core';
import { modals } from '@mantine/modals';
import { IconTrash } from '@tabler/icons-react';
import {
  type DatasetRecord,
  deleteDataset,
  fetchBranches,
  isCreatedByViewer,
} from '../../lib/branchFeatures';
import { useAction } from '../../plugins/survey/useAction';
import { useProjectsStore } from '../../projects/projectsStore';
import { removeLayersOf } from './results';
import { MAIN_BRANCH } from './savedLines';

export interface OpenedLines {
  dataset: DatasetRecord;
  contents: string;
}

interface DeleteSavedLinesProps {
  opened: OpenedLines;
  onDeleted: () => void;
}

export function DeleteSavedLines({ opened, onDeleted }: DeleteSavedLinesProps) {
  const { dataset, contents } = opened;
  const project = useProjectsStore(({ items }) => items.find(({ id }) => id === dataset.project_id));
  const { isBusy, failure, run } = useAction();

  if (!isCreatedByViewer(dataset) && project?.role !== 'owner') return null;

  const remove = () =>
    run(async () => {
      await deleteDataset(dataset.id);
      removeLayersOf(dataset.id);
      onDeleted();
    });

  const confirm = () =>
    run(async () => {
      const scenarios = (await fetchBranches(dataset.id)).filter(({ name }) => name !== MAIN_BRANCH);
      modals.openConfirmModal({
        title: `Delete "${dataset.name}"?`,
        children: (
          <Stack gap="xs">
            <Text size="sm">{`This deletes ${contents}, and everything else saved in the dataset, such as attached files.`}</Text>
            {scenarios.length > 0 && (
              <Text size="sm">{`Its scenarios are deleted too: ${scenarios.map(({ name }) => name).join(', ')}.`}</Text>
            )}
            {dataset.project_id !== null && (
              <Text size="sm">{`Everyone in ${project?.name ?? 'its project'} loses it.`}</Text>
            )}
            <Text size="sm">
              Its layers are taken off this map. Other saved maps and share links keep the lines copied into them. This
              cannot be undone.
            </Text>
          </Stack>
        ),
        labels: { confirm: 'Delete', cancel: 'Cancel' },
        confirmProps: { color: 'red' },
        onConfirm: () => void remove(),
      });
    });

  return (
    <>
      <Button
        size="xs"
        variant="subtle"
        color="red"
        leftSection={<IconTrash size={14} />}
        loading={isBusy}
        onClick={() => void confirm()}
      >
        {`Delete ${dataset.name}`}
      </Button>
      {failure}
    </>
  );
}
