import { create } from 'zustand';

interface CsvFile {
  fileName: string;
  text: string;
}

interface AreaTableState {
  // the first one is in the dialog
  waiting: CsvFile[];
  offer: (file: CsvFile) => void;
  finishFirst: () => void;
}

export const useAreaTableStore = create<AreaTableState>((set) => ({
  waiting: [],
  offer: (file) => set((s) => ({ waiting: [...s.waiting, file] })),
  finishFirst: () => set((s) => ({ waiting: s.waiting.slice(1) })),
}));
