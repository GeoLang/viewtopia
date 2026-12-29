import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Button, Group, Select, Stack, Text } from '@mantine/core';
import { GroupingEditor } from './GroupingEditor';
import { groupingKeyOf, type Grouping } from './quantities';

export interface GroupingRoutes {
  list: () => Promise<Grouping[]>;
  save: (grouping: Grouping) => Promise<void>;
  remove: (groupingId: string) => Promise<void>;
}

export function GroupedQuantities({
  routes,
  assetIds,
  canEdit,
  emptyText,
  onError,
  clearError,
  children,
}: {
  routes: GroupingRoutes;
  assetIds: string[];
  canEdit: boolean;
  emptyText: string;
  onError: (failure: unknown) => void;
  clearError: () => void;
  children: (chosen: Grouping, readAgain: () => Promise<void>) => ReactNode;
}) {
  const [groupings, setGroupings] = useState<Grouping[] | null>(null);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [edited, setEdited] = useState<{ grouping: Grouping | null } | null>(null);
  const chosen = groupings?.find(({ id }) => id === chosenId) ?? groupings?.[0] ?? null;

  const readGroupings = useCallback(async () => setGroupings(await routes.list()), [routes]);

  useEffect(() => {
    readGroupings().catch(onError);
  }, [readGroupings, onError]);

  const save = async (grouping: Grouping) => {
    clearError();
    await routes.save(grouping);
    setChosenId(grouping.id);
    setEdited(null);
    await readGroupings();
  };

  const remove = ({ id }: Grouping) => {
    clearError();
    routes.remove(id).then(readGroupings).catch(onError);
  };

  if (edited) {
    return (
      <GroupingEditor
        assetIds={assetIds}
        grouping={edited.grouping}
        onSave={save}
        onCancel={() => setEdited(null)}
        onError={onError}
      />
    );
  }

  return (
    <Stack gap="xs" data-testid="model-quantities">
      {groupings?.length === 0 && (
        <Text size="xs" c="dimmed">
          {emptyText}
        </Text>
      )}
      {groupings && chosen && (
        <Select
          size="xs"
          label="Grouping"
          allowDeselect={false}
          data={groupings.map(({ id, name }) => ({ value: id, label: name }))}
          value={chosen.id}
          onChange={setChosenId}
        />
      )}
      {chosen && children(chosen, readGroupings)}
      {canEdit && groupings && (
        <Group gap={4}>
          <Button size="compact-xs" variant="light" color="violet" onClick={() => setEdited({ grouping: null })}>
            New grouping
          </Button>
          {chosen && groupingKeyOf(chosen) !== null && (
            <Button size="compact-xs" variant="subtle" color="violet" onClick={() => setEdited({ grouping: chosen })}>
              Edit
            </Button>
          )}
          {chosen && (
            <Button size="compact-xs" variant="subtle" color="red" onClick={() => remove(chosen)}>
              Delete
            </Button>
          )}
        </Group>
      )}
    </Stack>
  );
}

export function useQuantitiesOf<T>(
  read: (groupingId: string) => Promise<T>,
  grouping: Grouping,
  onError: (failure: unknown) => void,
): T | null {
  const [quantities, setQuantities] = useState<T | null>(null);

  useEffect(() => {
    setQuantities(null);
    let cancelled = false;
    read(grouping.id)
      .then((answer) => {
        if (!cancelled) setQuantities(answer);
      })
      .catch((failure: unknown) => {
        if (!cancelled) onError(failure);
      });
    return () => {
      cancelled = true;
    };
  }, [read, grouping, onError]);

  return quantities;
}
