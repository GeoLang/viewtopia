export type ChangeGroup = 'added' | 'removed' | 'geometry' | 'data';

export const CHANGE_GROUPS: Record<ChangeGroup, { label: string; color: string }> = {
  added: { label: 'Added', color: '#2f9e44' },
  removed: { label: 'Removed', color: '#e03131' },
  geometry: { label: 'Moved or reshaped', color: '#f08c00' },
  data: { label: 'Only data changed', color: '#4c6ef5' },
};
export const CHANGE_GROUP_ORDER: ChangeGroup[] = ['added', 'removed', 'geometry', 'data'];

export const SEE_THROUGH = 'rgba(255, 255, 255, 0.12)';
