import { useRef, useState } from 'react';
import type { Tiles3dLayer } from '../../store/tiles3dLayers';
import type { ElementRow } from './elementService';
import { flyToElements } from './flyToElements';
import { useElementStore } from './store';

interface ElementChoice {
  id: string;
  label: string;
  additive: boolean;
  sceneControlsEnabled: boolean;
  readContents: () => Promise<ElementRow[]>;
  layer?: Tiles3dLayer;
}

export function useChooseContents(onError: (failure: unknown) => void) {
  const [resolvingLabel, setResolvingLabel] = useState<string | null>(null);
  const [nothingToChoose, setNothingToChoose] = useState<string | null>(null);
  const latestChoice = useRef(0);

  const chooseContents = async ({ id, label, additive, sceneControlsEnabled, readContents, layer }: ElementChoice) => {
    latestChoice.current += 1;
    const choice = latestChoice.current;
    const store = useElementStore.getState();
    setNothingToChoose(null);
    if (!sceneControlsEnabled) {
      if (layer) store.openModel(layer);
      store.focusElement(id);
      return;
    }
    setResolvingLabel(label);
    try {
      const contents = await readContents();
      if (choice !== latestChoice.current) return;
      if (layer) store.openModel(layer);
      if (contents.length === 0) {
        store.focusElement(id);
        setNothingToChoose(
          `${label} has no mesh and nothing with a mesh inside it, so it cannot be selected, hidden or isolated.`,
        );
        return;
      }
      store.selectElement(id, {
        additive,
        fromScene: false,
        contents: contents.map((row) => row.id),
      });
      flyToElements(contents);
    } catch (failure) {
      if (choice === latestChoice.current) onError(failure);
    } finally {
      if (choice === latestChoice.current) setResolvingLabel(null);
    }
  };

  return { chooseContents, resolvingLabel, nothingToChoose, setNothingToChoose };
}
