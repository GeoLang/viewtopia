import { useMemo, useState } from 'react';
import { ActionIcon, Badge, Button, Group, ScrollArea, Stack, Text, TextInput } from '@mantine/core';
import { IconArrowLeft, IconX } from '@tabler/icons-react';
import { filteredRows, isDrawable, type AddableRow, type ServiceListing, type ServiceRow } from './serviceListing';

const ROWS_PER_PAGE = 50;

interface ServiceRowItemProps {
  row: ServiceRow;
  isBusy: boolean;
  onAdd: (title: string, row: AddableRow) => void;
  onOpen: (address: string) => void;
}

function ServiceRowItem({ row, isBusy, onAdd, onOpen }: ServiceRowItemProps) {
  const { title, name, group, kind, action } = row;
  const details = [group, name === title ? '' : name].filter(Boolean).join(' · ');
  return (
    <Group gap="xs" wrap="nowrap" justify="space-between" data-testid="service-layer">
      <Stack gap={0} style={{ minWidth: 0 }}>
        <Text size="xs" c={'notDrawable' in action ? 'dimmed' : undefined} lineClamp={2} title={title}>
          {title}
        </Text>
        {details && (
          <Text size="xs" c="dimmed" truncate title={details}>
            {details}
          </Text>
        )}
        {'notDrawable' in action && (
          <Text size="xs" c="yellow">
            {action.notDrawable}
          </Text>
        )}
      </Stack>
      <Group gap={6} wrap="nowrap" style={{ flexShrink: 0 }}>
        <Badge size="xs" variant="light" color="gray">
          {kind}
        </Badge>
        {'addToMap' in action && (
          <Button size="compact-xs" color="violet" disabled={isBusy} aria-label={`Add ${title}`} onClick={() => onAdd(title, action)}>
            Add
          </Button>
        )}
        {'opensAddress' in action && (
          <Button size="compact-xs" variant="default" disabled={isBusy} aria-label={`Open ${title}`} onClick={() => onOpen(action.opensAddress)}>
            Open
          </Button>
        )}
      </Group>
    </Group>
  );
}

interface ServiceLayerListProps extends Omit<ServiceRowItemProps, 'row'> {
  listing: ServiceListing;
  onAddList?: (words: string) => void;
  onBack?: () => void;
  onClose: () => void;
}

export function ServiceLayerList({ listing, isBusy, onAdd, onAddList, onOpen, onBack, onClose }: ServiceLayerListProps) {
  const [words, setWords] = useState('');
  const [rowLimit, setRowLimit] = useState(ROWS_PER_PAGE);
  const found = useMemo(() => filteredRows(listing.rows, words), [listing, words]);
  const total = listing.rows.length.toLocaleString();
  return (
    <Stack gap="xs" data-testid="service-layers">
      <Group gap="xs" wrap="nowrap">
        {onBack && (
          <ActionIcon size="sm" variant="subtle" aria-label="Back" title="Back" onClick={onBack}>
            <IconArrowLeft size={14} />
          </ActionIcon>
        )}
        <Text size="sm" fw={600} flex={1} truncate title={listing.title}>
          {listing.title}
        </Text>
        <ActionIcon size="sm" variant="subtle" color="gray" aria-label="Close the list" title="Close the list" onClick={onClose}>
          <IconX size={14} />
        </ActionIcon>
      </Group>
      <TextInput
        size="xs"
        aria-label="Filter the list"
        placeholder="Filter by name"
        value={words}
        onChange={(event) => {
          setWords(event.currentTarget.value);
          setRowLimit(ROWS_PER_PAGE);
        }}
      />
      <Text size="xs" c="dimmed" data-testid="service-layer-count">
        {words.trim() === '' ? `${total} in the list` : `${found.length.toLocaleString()} of ${total}`}
      </Text>
      {onAddList && (
        <Button size="compact-xs" variant="light" disabled={isBusy || !found.some(isDrawable)} onClick={() => onAddList(words.trim())}>
          Add this list as a folder
        </Button>
      )}
      {/* mantine makes the content as wide as its longest name when min-width is not set */}
      <ScrollArea.Autosize mah={320} type="auto" scrollbars="y" offsetScrollbars styles={{ content: { minWidth: 0 } }}>
        <Stack gap={8}>
          {found.slice(0, rowLimit).map((row) => (
            <ServiceRowItem key={`${row.kind} ${row.group} ${row.name} ${row.title}`} row={row} isBusy={isBusy} onAdd={onAdd} onOpen={onOpen} />
          ))}
          {found.length > rowLimit && (
            <Button size="xs" variant="default" onClick={() => setRowLimit(rowLimit + ROWS_PER_PAGE)}>
              Show more
            </Button>
          )}
        </Stack>
      </ScrollArea.Autosize>
    </Stack>
  );
}
