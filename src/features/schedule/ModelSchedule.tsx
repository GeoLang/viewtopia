import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActionIcon, Button, ColorSwatch, FileButton, Group, ScrollArea, Slider, Stack, Text, UnstyledButton } from '@mantine/core';
import { IconPlayerPause, IconPlayerPlay } from '@tabler/icons-react';
import { useElementStore } from '../elements/store';
import { ScheduleLinksEditor } from './ScheduleLinksEditor';
import {
  buildStateOf,
  dayText,
  deleteSchedule,
  readLinkedElements,
  readSchedule,
  saveScheduleLinks,
  scheduleDays,
  taskDays,
  tasksByElement,
  uploadSchedule,
  type BuildState,
  type LinkedElements,
  type ModelScheduleAnswer,
  type ScheduleLinks,
  type ScheduleTask,
} from './schedule';
import { BUILD_COLORS, useBuildInScene } from './useBuildInScene';

const SCHEDULE_FILES = '.xml,.xer';
const PLAY_STEP_MS = 250;
const PLAY_STEPS = 100;
const TASKS_PER_PAGE = 100;
const STATE_TEXT: Record<BuildState, string> = {
  notStarted: 'Not started',
  building: 'Being built',
  late: 'Late',
  finished: 'Finished',
};

function Playback({
  tasks,
  linked,
  canShowInScene,
}: {
  tasks: ScheduleTask[];
  linked: LinkedElements;
  canShowInScene: boolean;
}) {
  const daysByTask = useMemo(() => new Map(tasks.map((task) => [task.id, taskDays(task)])), [tasks]);
  const { first, last } = useMemo(() => scheduleDays([...daysByTask.values()]), [daysByTask]);
  const tasksOf = useMemo(() => tasksByElement(linked.elementsByTask, daysByTask), [linked, daysByTask]);
  const [day, setDay] = useState(last);
  const [playing, setPlaying] = useState(false);
  const [shownCount, setShownCount] = useState(TASKS_PER_PAGE);
  const counts = useBuildInScene(tasksOf, day);

  useEffect(() => {
    if (!playing) return;
    const step = Math.max(1, Math.ceil((last - first) / PLAY_STEPS));
    const timer = setInterval(() => setDay((current) => Math.min(last, current + step)), PLAY_STEP_MS);
    return () => clearInterval(timer);
  }, [playing, first, last]);

  useEffect(() => {
    if (day === last) setPlaying(false);
  }, [day, last]);

  const togglePlaying = () => {
    if (!playing && day === last) setDay(first);
    setPlaying(!playing);
  };

  return (
    <Stack gap={4}>
      <Group gap="xs" wrap="nowrap">
        <ActionIcon variant="light" color="violet" aria-label={playing ? 'Pause' : 'Play'} onClick={togglePlaying}>
          {playing ? <IconPlayerPause size={16} /> : <IconPlayerPlay size={16} />}
        </ActionIcon>
        <Slider
          flex={1}
          size="sm"
          color="violet"
          label={null}
          min={first}
          max={last}
          value={day}
          thumbLabel="Date"
          onChange={(chosen) => {
            setPlaying(false);
            setDay(chosen);
          }}
        />
      </Group>
      <Text size="xs" fw={600} data-testid="schedule-date">
        {dayText(day)}
      </Text>
      <Stack gap={0} data-testid="schedule-counts">
        {(Object.keys(STATE_TEXT) as BuildState[]).map((state) => (
          <Group key={state} gap={4}>
            {state in BUILD_COLORS && (
              <ColorSwatch size={8} color={BUILD_COLORS[state as keyof typeof BUILD_COLORS]} withShadow={false} />
            )}
            <Text size="xs" c="dimmed">
              {STATE_TEXT[state]}: {counts[state].toLocaleString('en')}
            </Text>
          </Group>
        ))}
        {linked.elementsWithoutTask.length > 0 && (
          <Text size="xs" c="dimmed">
            Without a task, always shown: {linked.elementsWithoutTask.length.toLocaleString('en')}
          </Text>
        )}
      </Stack>
      <ScrollArea.Autosize mah={280}>
        <Stack gap={2} data-testid="schedule-tasks">
          {tasks.slice(0, shownCount).map((task) => {
            const elementIds = linked.elementsByTask[task.id] ?? [];
            const days = taskDays(task);
            return (
              <UnstyledButton
                key={task.id}
                data-testid={`schedule-task-${task.id}`}
                disabled={!canShowInScene || elementIds.length === 0}
                title={[...task.outline, task.name].join(' / ')}
                onClick={() => useElementStore.getState().selectElements(elementIds)}
              >
                <Text size="xs" lineClamp={1}>
                  {task.code} {task.name}
                </Text>
                <Text size="xs" c="dimmed">
                  {dayText(days.start)} to {dayText(days.finish)}, {STATE_TEXT[buildStateOf([days], day)].toLowerCase()},{' '}
                  {elementIds.length === 0 ? 'no elements' : `${elementIds.length.toLocaleString('en')} elements`}
                </Text>
              </UnstyledButton>
            );
          })}
          {tasks.length > shownCount && (
            <Button
              size="compact-xs"
              variant="subtle"
              color="gray"
              onClick={() => setShownCount((count) => count + TASKS_PER_PAGE)}
            >
              More tasks
            </Button>
          )}
        </Stack>
      </ScrollArea.Autosize>
    </Stack>
  );
}

export function ModelSchedule({
  assetId,
  canShowInScene,
  canEdit,
  onError,
  clearError,
}: {
  assetId: string;
  canShowInScene: boolean;
  canEdit: boolean;
  onError: (failure: unknown) => void;
  clearError: () => void;
}) {
  const [answer, setAnswer] = useState<ModelScheduleAnswer | null>(null);
  const [linked, setLinked] = useState<LinkedElements | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const resetFileInput = useRef<() => void>(null);

  const read = useCallback(async () => {
    const stored = await readSchedule(assetId);
    const elements = stored.schedule ? await readLinkedElements(assetId) : null;
    setAnswer(stored);
    setLinked(elements);
  }, [assetId]);

  useEffect(() => {
    read().catch(onError);
  }, [read, onError]);

  const change = (work: Promise<void>) => {
    clearError();
    setSaving(true);
    work
      .then(read)
      .catch(onError)
      .finally(() => {
        setSaving(false);
        resetFileInput.current?.();
      });
  };

  const saveLinks = async (links: ScheduleLinks) => {
    clearError();
    await saveScheduleLinks(assetId, links);
    await read();
    setEditing(false);
  };

  if (!answer) return null;
  const { schedule, links } = answer;

  if (editing && schedule) {
    return (
      <ScheduleLinksEditor
        assetId={assetId}
        tasks={schedule.tasks}
        links={links}
        onSave={saveLinks}
        onCancel={() => setEditing(false)}
        onError={onError}
      />
    );
  }

  return (
    <Stack gap="xs" data-testid="model-schedule">
      <Text size="xs" c="dimmed" data-testid="schedule-file">
        {schedule
          ? `${schedule.fileName}, ${schedule.tasks.length.toLocaleString('en')} tasks`
          : canEdit
            ? 'Upload a schedule as a Microsoft Project XML or a Primavera XER to play the build by date.'
            : 'No schedule is saved for this model.'}
      </Text>
      {schedule && linked && (
        <Playback key={schedule.fileName} tasks={schedule.tasks} linked={linked} canShowInScene={canShowInScene} />
      )}
      {linked && linked.missingTaskIds.length > 0 && canEdit && (
        <Text size="xs" c="yellow" data-testid="schedule-missing-tasks">
          Links to tasks that are not in this schedule: {linked.missingTaskIds.join(', ')}.
        </Text>
      )}
      {canEdit && (
        <Group gap={4}>
          <FileButton
            accept={SCHEDULE_FILES}
            resetRef={resetFileInput}
            onChange={(file) => file && change(uploadSchedule(assetId, file))}
          >
            {(props) => (
              <Button {...props} size="compact-xs" variant="light" color="violet" loading={saving}>
                {schedule ? 'Replace schedule' : 'Upload schedule'}
              </Button>
            )}
          </FileButton>
          {schedule && (
            <Button size="compact-xs" variant="light" color="violet" onClick={() => setEditing(true)}>
              Link elements
            </Button>
          )}
          {schedule && (
            <Button size="compact-xs" variant="subtle" color="red" onClick={() => change(deleteSchedule(assetId))}>
              Delete
            </Button>
          )}
        </Group>
      )}
    </Stack>
  );
}
