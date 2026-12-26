import { useEffect, useState } from 'react';
import { ActionIcon, Button, Group, MultiSelect, Select, Stack, Text, TextInput } from '@mantine/core';
import { IconTrash } from '@tabler/icons-react';
import { randomUuid } from '../../lib/randomUuid';
import {
  MOST_GROUPS,
  groupValuesOf,
  groupingKeyOf,
  listPropertyKeys,
  listPropertyValues,
  valuesFilter,
  type Grouping,
  type PropertyValue,
} from './quantities';

const CLASS_KEY = '@classFullName';
const COMMON_KEYS = [
  { value: CLASS_KEY, label: 'Class' },
  { value: '@storey', label: 'Storey' },
  { value: 'Type.Name', label: 'Type' },
  { value: 'Material[0].Name', label: 'Material (first layer)' },
];

interface EditedGroup {
  id: string;
  name: string;
  values: PropertyValue[];
}

function editedGroups(grouping: Grouping | null): EditedGroup[] {
  return (grouping?.groups ?? []).map(({ name, filter }) => ({
    id: randomUuid(),
    name,
    values: groupValuesOf(filter)?.values ?? [],
  }));
}

export function GroupingEditor({
  assetId,
  grouping,
  onSave,
  onCancel,
  onError,
}: {
  assetId: string;
  grouping: Grouping | null;
  onSave: (grouping: Grouping) => Promise<void>;
  onCancel: () => void;
  onError: (failure: unknown) => void;
}) {
  const [name, setName] = useState(grouping?.name ?? '');
  const [propertyKey, setPropertyKey] = useState((grouping && groupingKeyOf(grouping)) ?? CLASS_KEY);
  const [groups, setGroups] = useState(() => editedGroups(grouping));
  const [otherKeys, setOtherKeys] = useState<string[]>([]);
  const [knownValues, setKnownValues] = useState<PropertyValue[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listPropertyKeys(assetId)
      .then((keys) => {
        if (!cancelled) setOtherKeys(keys.filter((key) => !COMMON_KEYS.some(({ value }) => value === key)));
      })
      .catch(onError);
    return () => {
      cancelled = true;
    };
  }, [assetId, onError]);

  useEffect(() => {
    let cancelled = false;
    setKnownValues([]);
    listPropertyValues(assetId, propertyKey)
      .then((values) => {
        if (!cancelled) setKnownValues(values);
      })
      .catch(onError);
    return () => {
      cancelled = true;
    };
  }, [assetId, propertyKey, onError]);

  const choosePropertyKey = (key: string | null) => {
    if (key === null || key === propertyKey) return;
    setPropertyKey(key);
    setGroups([]);
  };

  const updateGroup = (id: string, change: Partial<EditedGroup>) => {
    setGroups((current) => current.map((group) => (group.id === id ? { ...group, ...change } : group)));
  };

  const save = () => {
    setSaving(true);
    onSave({
      id: grouping?.id ?? randomUuid(),
      name: name.trim(),
      groups: groups.map((group) => ({
        name: group.name.trim(),
        filter: valuesFilter(propertyKey, group.values),
      })),
    })
      .catch(onError)
      .finally(() => setSaving(false));
  };

  // a value of an older version can be missing in this one
  const valueTexts = [...new Set([...knownValues, ...groups.flatMap((group) => group.values)].map((value) => JSON.stringify(value)))];
  const valueOptions = valueTexts.map((text) => ({ value: text, label: String(JSON.parse(text)) }));
  const isComplete =
    name.trim() !== '' &&
    groups.length > 0 &&
    groups.every((group) => group.name.trim() !== '' && group.values.length > 0);

  return (
    <Stack gap="xs" data-testid="grouping-editor">
      <TextInput
        size="xs"
        label="Name"
        value={name}
        onChange={(event) => setName(event.currentTarget.value)}
      />
      <Select
        size="xs"
        label="Group by"
        searchable
        allowDeselect={false}
        data={[...COMMON_KEYS, ...otherKeys]}
        value={propertyKey}
        onChange={choosePropertyKey}
      />
      <Group gap={4}>
        <Button
          size="compact-xs"
          variant="light"
          color="violet"
          disabled={knownValues.length === 0 || knownValues.length > MOST_GROUPS}
          onClick={() =>
            setGroups(knownValues.map((value) => ({ id: randomUuid(), name: String(value), values: [value] })))
          }
        >
          One group per value
        </Button>
        <Button
          size="compact-xs"
          variant="subtle"
          color="violet"
          disabled={groups.length >= MOST_GROUPS}
          onClick={() => setGroups((current) => [...current, { id: randomUuid(), name: '', values: [] }])}
        >
          Add group
        </Button>
      </Group>
      {knownValues.length > MOST_GROUPS && (
        <Text size="xs" c="dimmed">
          This property has {knownValues.length} values, over the limit of {MOST_GROUPS} groups. Add groups and pick
          their values.
        </Text>
      )}
      {groups.map((group, position) => (
        <Stack gap={4} key={group.id} data-testid="edited-group">
          <Group gap={4} wrap="nowrap">
            <TextInput
              size="xs"
              flex={1}
              aria-label={`Name of group ${position + 1}`}
              placeholder="Group name"
              value={group.name}
              onChange={(event) => updateGroup(group.id, { name: event.currentTarget.value })}
            />
            <ActionIcon
              size="sm"
              variant="subtle"
              color="gray"
              aria-label={`Remove group ${position + 1}`}
              onClick={() => setGroups((current) => current.filter(({ id }) => id !== group.id))}
            >
              <IconTrash size={14} />
            </ActionIcon>
          </Group>
          <MultiSelect
            size="xs"
            aria-label={`Values of group ${position + 1}`}
            searchable
            data={valueOptions}
            value={group.values.map((value) => JSON.stringify(value))}
            onChange={(texts) =>
              updateGroup(group.id, { values: texts.map((text) => JSON.parse(text) as PropertyValue) })
            }
          />
        </Stack>
      ))}
      <Group gap={4}>
        <Button size="compact-xs" color="violet" disabled={!isComplete} loading={saving} onClick={save}>
          Save
        </Button>
        <Button size="compact-xs" variant="subtle" color="gray" onClick={onCancel}>
          Cancel
        </Button>
      </Group>
    </Stack>
  );
}
