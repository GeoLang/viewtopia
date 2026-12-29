import { useEffect, useMemo } from 'react';
import { useElementStore, type ModelAppearance } from '../elements/store';
import { buildStateOf, type BuildState, type TaskDays } from './schedule';

export const BUILD_COLORS = { building: '#f08c00', late: '#e03131' };

export function useBuildInScene(
  tasksByLayer: ReadonlyMap<string, ReadonlyMap<string, TaskDays[]>>,
  day: number,
): Record<BuildState, number> {
  const { counts, appearances } = useMemo(() => {
    const counts: Record<BuildState, number> = { notStarted: 0, building: 0, late: 0, finished: 0 };
    const appearances = new Map<string, ModelAppearance>();
    for (const [layerId, tasksOf] of tasksByLayer) {
      const notBuilt = new Set<string>();
      const colorById = new Map<string, string>();
      for (const [id, tasks] of tasksOf) {
        const state = buildStateOf(tasks, day);
        counts[state] += 1;
        if (state === 'notStarted') notBuilt.add(id);
        if (state === 'building' || state === 'late') colorById.set(id, BUILD_COLORS[state]);
      }
      appearances.set(layerId, { notBuilt, colorById });
    }
    return { counts, appearances };
  }, [tasksByLayer, day]);

  useEffect(() => {
    useElementStore.getState().setAppearances(appearances);
  }, [appearances]);

  useEffect(
    () => () => {
      useElementStore.getState().setAppearances(new Map());
    },
    [],
  );

  return counts;
}
