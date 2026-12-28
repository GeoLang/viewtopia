import { create } from 'zustand';
import { SIMPLESTYLE_KEYS } from '../features/symbology/symbology';
import { useAgentLayerStore } from './agentLayers';
import { useAppStore } from './app';

/** One property row of a picked feature. */
export interface FeatureProp {
  id: string;
  value: string;
}

export const toRow = (id: string, val: unknown): FeatureProp => ({
  id,
  value:
    typeof val === 'object'
      ? // JSON.stringify raises on a BigInt, which cesium answers for INT64 properties
        JSON.stringify(val, (_key, nested) => (typeof nested === 'bigint' ? String(nested) : nested))
      : String(val),
});

export function propsToRows(bag: Record<string, unknown>): FeatureProp[] {
  return Object.entries(bag)
    .filter(([id, val]) => val !== undefined && val !== null && !SIMPLESTYLE_KEYS.includes(id))
    .map(([id, val]) => toRow(id, val));
}

export function clickFieldsOf(layerId: string | null): string[] | undefined {
  return useAgentLayerStore.getState().layers.find((layer) => layer.id === layerId)?.clickFields;
}

export function fieldRows(bag: Record<string, unknown>, fields: string[]): FeatureProp[] {
  return fields.flatMap((field) => propsToRows({ [field]: bag[field] }));
}

interface FeaturePickerState {
  /** When true, clicking a 3D Tiles feature inspects + highlights it. */
  enabled: boolean;
  place: [longitude: number, latitude: number] | null;
  /** Properties of the most recently picked feature (null = nothing picked). */
  selected: FeatureProp[] | null;
  /** Pointer is over a pickable feature; read by the deck overlay's getCursor. */
  hovering: boolean;
  toggle: () => void;
  setEnabled: (enabled: boolean) => void;
  setPlace: (place: [longitude: number, latitude: number] | null) => void;
  setSelected: (selected: FeatureProp[] | null) => void;
  setHovering: (hovering: boolean) => void;
}

// Inspect is the picking mode itself, not just a panel — opening it arms the
// picker (the panel's switch mirrors this), closing it disarms.
export function toggleInspectPanel() {
  const { activePanel, togglePanel } = useAppStore.getState();
  const opening = activePanel !== 'featurePicker';
  togglePanel('featurePicker');
  useFeaturePickerStore.getState().setEnabled(opening);
}

export const useFeaturePickerStore = create<FeaturePickerState>((set) => ({
  enabled: false,
  place: null,
  selected: null,
  hovering: false,
  toggle: () =>
    set((s) => ({ enabled: !s.enabled, selected: s.enabled ? null : s.selected })),
  setEnabled: (enabled) => set((s) => ({ enabled, hovering: enabled && s.hovering })),
  setHovering: (hovering) => set({ hovering }),
  setPlace: (place) => set({ place }),
  setSelected: (selected) => {
    // The properties only render inside the picker panel, so a pick made while
    // it's closed would be invisible.
    if (selected) useAppStore.getState().setActivePanel('featurePicker');
    set({ selected });
  },
}));
