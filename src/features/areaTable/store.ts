import { create } from 'zustand';
import type { AreaTable } from './areaTable';

interface AreaTableState {
  // the first one is in the dialog
  waiting: AreaTable[];
  offer: (table: AreaTable) => void;
  finishFirst: () => void;
}

export const useAreaTableStore = create<AreaTableState>((set) => ({
  waiting: [],
  offer: (table) => set((s) => ({ waiting: [...s.waiting, table] })),
  finishFirst: () => set((s) => ({ waiting: s.waiting.slice(1) })),
}));
