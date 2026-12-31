import { create } from 'zustand';
import type { StoredLayer } from './geodatabases';
import { MEBIBYTE } from './tableSize';

const MOST_BYTES_WITHOUT_CHOICE = 50 * MEBIBYTE;

interface LayerChoice {
  geodatabaseName: string;
  layers: StoredLayer[];
  open: (layers: StoredLayer[]) => Promise<void>;
}

interface LayerChoiceState {
  // the first one is in the dialog
  waiting: LayerChoice[];
  offer: (choice: LayerChoice) => void;
  finishFirst: () => void;
}

export const useLayerChoiceStore = create<LayerChoiceState>((set) => ({
  waiting: [],
  offer: (choice) => set((s) => ({ waiting: [...s.waiting, choice] })),
  finishFirst: () => set((s) => ({ waiting: s.waiting.slice(1) })),
}));

export function needsLayerChoice(layers: StoredLayer[]): boolean {
  const byteSize = layers.reduce((sum, layer) => sum + layer.byteSize, 0);
  return layers.length > 1 && byteSize > MOST_BYTES_WITHOUT_CHOICE;
}
