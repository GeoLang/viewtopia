import { useCallback, useEffect, useState } from 'react';
import { Button, Group, ScrollArea, Select, Stack, Table, Text } from '@mantine/core';
import { CopyField } from '../auth/AccountForm';
import { useAuthStore } from '../auth/store';
import { exportQuantitiesCsv, quantitiesCsvPath, saveDownloadedFile } from '../coordination/api';
import { GroupingEditor } from './GroupingEditor';
import {
  deleteGrouping,
  groupingKeyOf,
  listGroupings,
  readQuantities,
  saveGrouping,
  totalOf,
  type Grouping,
  type GroupingQuantities,
  type Quantities,
} from './quantities';

function volumeText(cubicMetres: number): string {
  return cubicMetres.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function QuantityRow({ name, quantities, bold = false }: { name: string; quantities: Quantities; bold?: boolean }) {
  return (
    <Table.Tr fw={bold ? 600 : undefined}>
      <Table.Td>{name}</Table.Td>
      <Table.Td ta="right">{quantities.elements.toLocaleString('en')}</Table.Td>
      <Table.Td ta="right">{volumeText(quantities.cubicMetres)}</Table.Td>
    </Table.Tr>
  );
}

function QuantityTable({ quantities }: { quantities: GroupingQuantities }) {
  const total = totalOf(quantities);
  const filledGroups = quantities.groups.filter(({ elements }) => elements > 0);
  const emptyCount = quantities.groups.length - filledGroups.length;
  return (
    <>
      <ScrollArea.Autosize mah={320}>
        <Table fz="xs" verticalSpacing={2} data-testid="quantity-table">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Group</Table.Th>
              <Table.Th ta="right">Elements</Table.Th>
              <Table.Th ta="right">Volume, m³</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {filledGroups.map((group) => (
              <QuantityRow key={group.name} name={group.name} quantities={group} />
            ))}
            {quantities.notGrouped.elements > 0 && (
              <QuantityRow name="Not grouped" quantities={quantities.notGrouped} />
            )}
            <QuantityRow name="Total" quantities={total} bold />
          </Table.Tbody>
        </Table>
      </ScrollArea.Autosize>
      {emptyCount > 0 && (
        <Text size="xs" c="dimmed" data-testid="quantities-empty-groups">
          {emptyCount === 1 ? '1 group has' : `${emptyCount} groups have`} no element with a shape in this version.
        </Text>
      )}
      {total.elementsWithoutVolume > 0 && (
        <Text size="xs" c="yellow" data-testid="quantities-without-volume">
          {total.elementsWithoutVolume.toLocaleString('en')} of {total.elements.toLocaleString('en')} elements have no
          volume, because their shape is open or incomplete. The total leaves them out.
        </Text>
      )}
    </>
  );
}

function QuantitiesCsv({
  assetId,
  grouping,
  onError,
}: {
  assetId: string;
  grouping: Grouping;
  onError: (failure: unknown) => void;
}) {
  return (
    <Stack gap={4} data-testid="quantities-csv">
      <Group gap={4}>
        <Button
          size="compact-xs"
          variant="light"
          color="violet"
          onClick={() => exportQuantitiesCsv(assetId, grouping).then(saveDownloadedFile).catch(onError)}
        >
          Download CSV
        </Button>
      </Group>
      <CopyField label="CSV link" value={`${window.location.origin}${quantitiesCsvPath(assetId, grouping.id)}`} />
      <Text size="xs" c="dimmed">
        For Power BI and Excel. Add ?access_token= and an access token from your account that may load assets.
      </Text>
    </Stack>
  );
}

export function ModelQuantities({
  assetId,
  canEdit,
  onError,
  clearError,
}: {
  assetId: string;
  canEdit: boolean;
  onError: (failure: unknown) => void;
  clearError: () => void;
}) {
  const signedIn = useAuthStore((s) => s.token !== null);
  const [groupings, setGroupings] = useState<Grouping[] | null>(null);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [quantities, setQuantities] = useState<GroupingQuantities | null>(null);
  const [edited, setEdited] = useState<{ grouping: Grouping | null } | null>(null);

  const chosen = groupings?.find(({ id }) => id === chosenId) ?? groupings?.[0] ?? null;

  const readGroupings = useCallback(async () => {
    setGroupings(await listGroupings(assetId));
  }, [assetId]);

  useEffect(() => {
    readGroupings().catch(onError);
  }, [readGroupings, onError]);

  useEffect(() => {
    setQuantities(null);
    if (!chosen) return;
    let cancelled = false;
    readQuantities(assetId, chosen.id)
      .then((read) => {
        if (!cancelled) setQuantities(read);
      })
      .catch(onError);
    return () => {
      cancelled = true;
    };
  }, [assetId, chosen, onError]);

  const save = async (grouping: Grouping) => {
    clearError();
    await saveGrouping(assetId, grouping);
    setChosenId(grouping.id);
    setEdited(null);
    await readGroupings();
  };

  const remove = ({ id }: Grouping) => {
    clearError();
    deleteGrouping(assetId, id).then(readGroupings).catch(onError);
  };

  if (edited) {
    return (
      <GroupingEditor
        assetId={assetId}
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
          {canEdit
            ? 'Group the elements of this model to see how many there are and their volume.'
            : 'No quantities are saved for this model.'}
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
      {quantities && <QuantityTable quantities={quantities} />}
      {signedIn && chosen && quantities && <QuantitiesCsv assetId={assetId} grouping={chosen} onError={onError} />}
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
