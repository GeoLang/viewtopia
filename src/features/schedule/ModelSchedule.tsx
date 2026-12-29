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
  type LinkedSchedule,
  type ModelScheduleAnswer,
  type ScheduleLinks,
  type ScheduleRoutes,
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
  linked: LinkedSchedule;
  canShowInScene: boolean;
}) {
  const daysByTask = useMemo(() => new Map(tasks.map((task) => [task.id, taskDays(task)])), [tasks]);
  const { first, last } = useMemo(() => scheduleDays([...daysByTask.values()]), [daysByTask]);
  const tasksByLayer = useMemo(
    () => new Map(linked.models.map((model) => [model.layerId, tasksByElement(model.elementsByTask, daysByTask)])),
    [linked, daysByTask],
  );
  const withoutTaskCount = linked.models.reduce((sum, { elementsWithoutTask }) => sum + elementsWithoutTask.length, 0);
  const [day, setDay] = useState(last);
  const [playing, setPlaying] = useState(false);
  const [shownCount, setShownCount] = useState(TASKS_PER_PAGE);
  const counts = useBuildInScene(tasksByLayer, day);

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
        {withoutTaskCount > 0 && (
          <Text size="xs" c="dimmed">
            Without a task, always shown: {withoutTaskCount.toLocaleString('en')}
          </Text>
        )}
      </Stack>
      <ScrollArea.Autosize mah={280}>
        <Stack gap={2} data-testid="schedule-tasks">
          {tasks.slice(0, shownCount).map((task) => {
            const idsByLayer = new Map(
              linked.models.map(({ layerId, elementsByTask }) => [layerId, elementsByTask[task.id] ?? []]),
            );
            const elementCount = [...idsByLayer.values()].reduce((sum, ids) => sum + ids.length, 0);
            const days = taskDays(task);
            return (
              <UnstyledButton
                key={task.id}
                data-testid={`schedule-task-${task.id}`}
                disabled={!canShowInScene || elementCount === 0}
                title={[...task.outline, task.name].join(' / ')}
                onClick={() => useElementStore.getState().selectInModels(idsByLayer)}
              >
                <Text size="xs" lineClamp={1}>
                  {task.code} {task.name}
                </Text>
                <Text size="xs" c="dimmed">
                  {dayText(days.start)} to {dayText(days.finish)}, {STATE_TEXT[buildStateOf([days], day)].toLowerCase()},{' '}
                  {elementCount === 0 ? 'no elements' : `${elementCount.toLocaleString('en')} elements`}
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

export interface ScheduleViewProps {
  canShowInScene: boolean;
  canEdit: boolean;
  onError: (failure: unknown) => void;
  clearError: () => void;
}

export function ScheduleView({
  routes,
  assetIds,
  emptyText,
  canShowInScene,
  canEdit,
  onError,
  clearError,
}: { routes: ScheduleRoutes; assetIds: string[]; emptyText: string } & ScheduleViewProps) {
  const [answer, setAnswer] = useState<ModelScheduleAnswer | null>(null);
  const [linked, setLinked] = useState<LinkedSchedule | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const resetFileInput = useRef<() => void>(null);

  const read = useCallback(async () => {
    const stored = await routes.read();
    const elements = stored.schedule ? await routes.readLinked() : null;
    setAnswer(stored);
    setLinked(elements);
  }, [routes]);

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
    await routes.saveLinks(links);
    await read();
    setEditing(false);
  };

  if (!answer) return null;
  const { schedule, links } = answer;

  if (editing && schedule) {
    return (
      <ScheduleLinksEditor
        assetIds={assetIds}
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
            : emptyText}
      </Text>
      {schedule && linked && (
        <Playback key={schedule.fileName} tasks={schedule.tasks} linked={linked} canShowInScene={canShowInScene} />
      )}
      {linked?.leftOut.map(({ name, reason }) => (
        <Text key={name} size="xs" c="yellow" data-testid="schedule-model-left-out">
          {name} is left out: {reason}.
        </Text>
      ))}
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
            onChange={(file) => file && change(routes.upload(file))}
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
            <Button size="compact-xs" variant="subtle" color="red" onClick={() => change(routes.remove())}>
              Delete
            </Button>
          )}
        </Group>
      )}
    </Stack>
  );
}

export function ModelSchedule({ assetId, ...rest }: { assetId: string } & ScheduleViewProps) {
  const layerId = useElementStore((state) => state.model?.layerId ?? assetId);
  const routes = useMemo<ScheduleRoutes>(
    () => ({
      read: () => readSchedule(assetId),
      readLinked: async () => {
        const { missingTaskIds, ...linked } = await readLinkedElements(assetId);
        return { models: [{ layerId, ...linked }], missingTaskIds, leftOut: [] };
      },
      upload: (file) => uploadSchedule(assetId, file),
      remove: () => deleteSchedule(assetId),
      saveLinks: (links) => saveScheduleLinks(assetId, links),
    }),
    [assetId, layerId],
  );
  return <ScheduleView {...rest} routes={routes} assetIds={[assetId]} emptyText="No schedule is saved for this model." />;
}
