import { assetPath, tiletopiaFetch, withQuery } from '../coordination/api';
import { readElementJson, sendElementChange, type ElementFilter } from '../elements/elementService';

export interface ScheduleTask {
  id: string;
  code: string;
  name: string;
  outline: string[];
  plannedStart: string;
  plannedFinish: string;
  actualStart: string | null;
  actualFinish: string | null;
}

export interface TaskFilter {
  taskId: string;
  filter: ElementFilter;
}

export interface ScheduleLinks {
  taskCodeProperty: string | null;
  filters: TaskFilter[];
}

export interface ModelScheduleAnswer {
  schedule: { fileName: string; tasks: ScheduleTask[] } | null;
  links: ScheduleLinks;
}

export interface LinkedElements {
  elementsByTask: Record<string, string[]>;
  elementsWithoutTask: string[];
}

export interface LinkedModel extends LinkedElements {
  layerId: string;
}

export interface LinkedSchedule {
  models: LinkedModel[];
  missingTaskIds: string[];
  leftOut: { name: string; reason: string }[];
}

export interface ScheduleRoutes {
  read: () => Promise<ModelScheduleAnswer>;
  readLinked: () => Promise<LinkedSchedule>;
  upload: (file: File) => Promise<void>;
  remove: () => Promise<void>;
  saveLinks: (links: ScheduleLinks) => Promise<void>;
}

export function readSchedule(assetId: string): Promise<ModelScheduleAnswer> {
  return readElementJson(assetId, 'schedule');
}

export function readLinkedElements(assetId: string): Promise<LinkedElements & { missingTaskIds: string[] }> {
  return readElementJson(assetId, 'schedule/elements');
}

export async function uploadSchedule(assetId: string, file: File): Promise<void> {
  await tiletopiaFetch(withQuery(assetPath(assetId, 'schedule'), { fileName: file.name }), { method: 'PUT', body: file });
}

export async function deleteSchedule(assetId: string): Promise<void> {
  await sendElementChange(assetId, 'schedule', 'DELETE');
}

export async function saveScheduleLinks(assetId: string, links: ScheduleLinks): Promise<void> {
  await sendElementChange(assetId, 'schedule/links', 'PUT', links);
}

const DAY_MS = 86_400_000;

// tiletopia writes schedule dates without a time zone, and UTC days all have 24 hours
export function dayOf(date: string): number {
  return Date.parse(`${date.slice(0, 10)}T00:00:00Z`) / DAY_MS;
}

export function dayText(day: number): string {
  return new Date(day * DAY_MS).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export interface TaskDays {
  start: number;
  finish: number;
  plannedFinish: number;
}

export function taskDays({ plannedStart, plannedFinish, actualStart, actualFinish }: ScheduleTask): TaskDays {
  const planned = { start: dayOf(plannedStart), finish: dayOf(plannedFinish) };
  const start = actualStart === null ? planned.start : dayOf(actualStart);
  // a started task with no finish date is expected to take as long as planned
  const finish = actualFinish === null ? start + planned.finish - planned.start : dayOf(actualFinish);
  return { start, finish: Math.max(start, finish), plannedFinish: planned.finish };
}

export type BuildState = 'notStarted' | 'building' | 'late' | 'finished';

export function buildStateOf(tasks: TaskDays[], day: number): BuildState {
  if (tasks.every(({ start }) => day < start)) return 'notStarted';
  const unfinished = tasks.filter(({ finish }) => day <= finish);
  if (unfinished.length === 0) return 'finished';
  return unfinished.some(({ plannedFinish }) => day > plannedFinish) ? 'late' : 'building';
}

export function scheduleDays(tasks: TaskDays[]): { first: number; last: number } {
  return tasks.reduce(
    ({ first, last }, { start, finish }) => ({ first: Math.min(first, start - 1), last: Math.max(last, finish + 1) }),
    { first: Number.POSITIVE_INFINITY, last: Number.NEGATIVE_INFINITY },
  );
}

export function tasksByElement(
  elementsByTask: LinkedElements['elementsByTask'],
  daysByTask: ReadonlyMap<string, TaskDays>,
): Map<string, TaskDays[]> {
  const tasksOf = new Map<string, TaskDays[]>();
  for (const [taskId, elementIds] of Object.entries(elementsByTask)) {
    const days = daysByTask.get(taskId);
    if (!days) throw new Error(`The answer has elements for the task ${taskId}, which is not in the schedule.`);
    for (const id of elementIds) {
      const known = tasksOf.get(id);
      if (known) known.push(days);
      else tasksOf.set(id, [days]);
    }
  }
  return tasksOf;
}
