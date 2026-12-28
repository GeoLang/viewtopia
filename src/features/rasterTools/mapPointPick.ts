import { useEffect, useId, useRef } from 'react';
import { create } from 'zustand';
import type { ToolClickHandlers } from '../../hooks/useToolClicksMapLibre';
import type { LonLat } from './rasterOps';

export interface PickedPlace {
  title: string;
  point: LonLat;
}

interface MapPointPickState {
  // id of the form field that gets the next click on the map
  mode: string | null;
  onPick: (point: LonLat) => void;
  places: PickedPlace[];
}

const ignorePick = () => {};

export const useMapPointPickStore = create<MapPointPickState>(() => ({
  mode: null,
  onPick: ignorePick,
  places: [],
}));

export function stopMapPointPick(): void {
  useMapPointPickStore.setState({ mode: null, onPick: ignorePick });
}

export const mapPointPickClicks: ToolClickHandlers = {
  onClick: (longitude, latitude) => useMapPointPickStore.getState().onPick([longitude, latitude]),
  onDoubleClick: () => {},
};

export function useMapPointPick(onPick: (point: LonLat) => void) {
  const fieldId = useId();
  const isPicking = useMapPointPickStore((state) => state.mode === fieldId);
  const newestOnPick = useRef(onPick);
  useEffect(() => {
    newestOnPick.current = onPick;
  });

  useEffect(() => {
    if (!isPicking) return;
    const stopOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // the panel closes on an Escape that arrives at the window
      event.stopPropagation();
      stopMapPointPick();
    };
    window.addEventListener('keydown', stopOnEscape, { capture: true });
    return () => {
      window.removeEventListener('keydown', stopOnEscape, { capture: true });
      if (useMapPointPickStore.getState().mode === fieldId) stopMapPointPick();
    };
  }, [isPicking, fieldId]);

  const startPicking = () =>
    useMapPointPickStore.setState({ mode: fieldId, onPick: (point) => newestOnPick.current(point) });
  return { isPicking, startPicking };
}
