import { useEffect, useMemo } from 'react';
import { useElementStore } from '../elements/store';
import { buildStateOf, type BuildState, type TaskDays } from './schedule';

export const BUILD_COLORS = { building: '#f08c00', late: '#e03131' };

export function useBuildInScene(tasksOf: ReadonlyMap<string, TaskDays[]> | null, day: number): Record<BuildState, number> {
  const { counts, notBuilt, colorById } = useMemo(() => {
    const counts: Record<BuildState, number> = { notStarted: 0, building: 0, late: 0, finished: 0 };
    const notBuilt = new Set<string>();
    const colorById = new Map<string, string>();
    for (const [id, tasks] of tasksOf ?? []) {
      const state = buildStateOf(tasks, day);
      counts[state] += 1;
      if (state === 'notStarted') notBuilt.add(id);
      if (state === 'building' || state === 'late') colorById.set(id, BUILD_COLORS[state]);
    }
    return { counts, notBuilt, colorById };
  }, [tasksOf, day]);

  useEffect(() => {
    useElementStore.getState().setNotBuilt(notBuilt);
    useElementStore.getState().setColorById(colorById);
  }, [notBuilt, colorById]);

  useEffect(
    () => () => {
      useElementStore.getState().setNotBuilt(new Set());
      useElementStore.getState().setColorById(null);
    },
    [],
  );

  return counts;
}
