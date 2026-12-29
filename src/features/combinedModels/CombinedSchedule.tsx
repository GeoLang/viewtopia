import { useMemo } from 'react';
import { ScheduleView, type ScheduleViewProps } from '../schedule/ModelSchedule';
import type { CombinedModel } from './combinedModelsApi';
import { combinedScheduleRoutes } from './combinedScheduleRoutes';

export function CombinedSchedule({ combined, ...rest }: { combined: CombinedModel } & ScheduleViewProps) {
  const routes = useMemo(() => combinedScheduleRoutes(combined.id), [combined]);
  return (
    <ScheduleView
      {...rest}
      routes={routes}
      assetIds={combined.models.flatMap(({ newest }) => newest?.id ?? [])}
      emptyText="No schedule is saved for this combined model."
    />
  );
}
