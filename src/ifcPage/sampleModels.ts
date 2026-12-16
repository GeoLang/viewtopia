export const SAMPLE_NAME = 'duplex.ifc';
export const OLDER_SAMPLE_NAME = 'duplex-older.ifc';
export const SAMPLE_IDS_NAME = 'duplex.ids';
export const SAMPLE_GROUND_FLOOR = 'Level 1';
export const SAMPLE_WALL_AREAS = {
  groupBy: 'Pset_WallCommon.Reference',
  sumKey: 'PSet_Revit_Dimensions.Area',
};

export type GuidedStart = 'ids' | 'compare' | 'floor_plan' | 'wall_areas';

export const GUIDED_STARTS: { start: GuidedStart; label: string }[] = [
  { start: 'ids', label: 'Check the house against an IDS' },
  { start: 'compare', label: 'See what changed since an older version' },
  { start: 'floor_plan', label: 'Open the ground floor plan' },
  { start: 'wall_areas', label: 'Add up wall areas by wall type' },
];

export async function fetchSample(name: string, signal?: AbortSignal): Promise<File> {
  const response = await fetch(`samples/${name}`, { signal });
  if (!response.ok) throw new Error(`The sample answered HTTP ${response.status}.`);
  // savedKeyOf includes lastModified, and new files default to the current time
  return new File([await response.blob()], name, { lastModified: 0 });
}
