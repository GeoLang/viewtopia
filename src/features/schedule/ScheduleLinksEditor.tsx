import { useState } from 'react';
import { ActionIcon, Button, Fieldset, Group, Select, Stack, Text } from '@mantine/core';
import { IconTrash } from '@tabler/icons-react';
import { ElementSetPicker } from '../elements/ElementSetPicker';
import { CLASS_KEY, usePropertyKeyOptions, usePropertyValues } from '../elements/propertyChoices';
import { groupValuesOf, valuesFilter, type GroupValues } from '../elements/quantities';
import type { ScheduleLinks, ScheduleTask, TaskFilter } from './schedule';

// tiletopia refuses more filters on one schedule
const MOST_FILTERS = 100;
// mantine renders every option of an open Select
const MOST_LISTED_TASKS = 100;
const STOREY_KEY = '@storey';
const NO_VALUES: GroupValues = { key: CLASS_KEY, values: [] };

function taskLabel({ code, name }: ScheduleTask): string {
  return `${code} ${name}`;
}

function filterText({ filter }: TaskFilter): string {
  const parts = Object.entries(filter).map(([key, condition]) => groupValuesOf({ [key]: condition })?.values.join(', '));
  return parts.includes(undefined) ? JSON.stringify(filter) : parts.join(' on ');
}

export function ScheduleLinksEditor({
  assetIds,
  tasks,
  links,
  onSave,
  onCancel,
  onError,
}: {
  assetIds: string[];
  tasks: ScheduleTask[];
  links: ScheduleLinks;
  onSave: (links: ScheduleLinks) => Promise<void>;
  onCancel: () => void;
  onError: (failure: unknown) => void;
}) {
  const [taskCodeProperty, setTaskCodeProperty] = useState(links.taskCodeProperty);
  const [filters, setFilters] = useState(links.filters);
  const [newTaskId, setNewTaskId] = useState<string | null>(null);
  const [newElements, setNewElements] = useState(NO_VALUES);
  const [newStorey, setNewStorey] = useState<string | null>(null);
  const storeys = usePropertyValues(assetIds, STOREY_KEY, onError);
  const [saving, setSaving] = useState(false);
  // the rule compares property values, and class and storey are fields of the element
  const properties = usePropertyKeyOptions(assetIds, onError).filter(
    (option) => !(typeof option === 'string' ? option : option.value).startsWith('@'),
  );
  const labelByTask = new Map(tasks.map((task) => [task.id, taskLabel(task)]));

  const addFilter = (taskId: string) => {
    const filter = {
      ...valuesFilter(newElements.key, newElements.values),
      ...(newStorey === null ? {} : valuesFilter(STOREY_KEY, [newStorey])),
    };
    const added = { taskId, filter };
    const isKnown = filters.some((link) => JSON.stringify(link) === JSON.stringify(added));
    if (!isKnown) setFilters([...filters, added]);
    setNewTaskId(null);
    setNewElements(NO_VALUES);
    setNewStorey(null);
  };

  const save = () => {
    setSaving(true);
    onSave({ taskCodeProperty, filters })
      .catch(onError)
      .finally(() => setSaving(false));
  };

  return (
    <Stack gap="xs" data-testid="schedule-links-editor">
      <Select
        size="xs"
        label="Property with the task code"
        description="An element belongs to the task whose code is in this property."
        placeholder="None"
        searchable
        clearable
        data={properties}
        value={taskCodeProperty}
        onChange={setTaskCodeProperty}
      />
      {filters.map((link, position) => (
        <Group key={JSON.stringify(link)} gap={4} wrap="nowrap" justify="space-between" data-testid="schedule-filter">
          <Text size="xs" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
            {labelByTask.get(link.taskId) ?? `${link.taskId}, not in this schedule`}: {filterText(link)}
          </Text>
          <ActionIcon
            size="sm"
            variant="subtle"
            color="gray"
            aria-label={`Remove link ${position + 1}`}
            onClick={() => setFilters((current) => current.filter((_, index) => index !== position))}
          >
            <IconTrash size={14} />
          </ActionIcon>
        </Group>
      ))}
      <Fieldset legend="Link elements to a task" p="xs">
        <Select
          size="xs"
          label="Task"
          searchable
          limit={MOST_LISTED_TASKS}
          data={tasks.map((task) => ({ value: task.id, label: taskLabel(task) }))}
          value={newTaskId}
          onChange={setNewTaskId}
        />
        <ElementSetPicker
          assetIds={assetIds}
          chosen={newElements}
          noValuesText="Pick at least one"
          onChange={(chosen) => {
            setNewElements(chosen);
            if (chosen.key === STOREY_KEY) setNewStorey(null);
          }}
          onError={onError}
        />
        {newElements.key !== STOREY_KEY && (
          <Select
            size="xs"
            label="On storey"
            placeholder="Every storey"
            clearable
            data={storeys.map(String)}
            value={newStorey}
            onChange={setNewStorey}
          />
        )}
        <Button
          mt="xs"
          size="compact-xs"
          variant="light"
          color="violet"
          disabled={newTaskId === null || newElements.values.length === 0 || filters.length >= MOST_FILTERS}
          onClick={() => newTaskId !== null && addFilter(newTaskId)}
        >
          Add link
        </Button>
      </Fieldset>
      <Group gap={4}>
        <Button size="compact-xs" color="violet" loading={saving} onClick={save}>
          Save
        </Button>
        <Button size="compact-xs" variant="subtle" color="gray" onClick={onCancel}>
          Cancel
        </Button>
      </Group>
    </Stack>
  );
}
