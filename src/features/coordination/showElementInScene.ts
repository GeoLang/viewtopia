import { useMemo, useRef, useState } from 'react';
import { TiletopiaElementService, resolveElementIds, type ElementRow } from '../elements/elementService';
import { flyToElements } from '../elements/flyToElements';
import { useElementStore } from '../elements/store';

export function failureText(failure: unknown): string {
  return failure instanceof Error ? failure.message : String(failure);
}

interface ElementTexts {
  name: string;
  notInModelNote: string;
}

export function useShowElementInScene(assetId: string) {
  const service = useMemo(() => new TiletopiaElementService(assetId), [assetId]);
  const latestShow = useRef(0);
  const [showNote, setShowNote] = useState<string | null>(null);
  const [showError, setShowError] = useState<string | null>(null);

  const locate = async (
    from: TiletopiaElementService,
    id: string,
    { name, notInModelNote }: ElementTexts,
  ): Promise<ElementRow[]> => {
    latestShow.current += 1;
    const choice = latestShow.current;
    setShowError(null);
    setShowNote(null);
    try {
      const { located, notFound } = await resolveElementIds(from, [id]);
      if (choice !== latestShow.current) return [];
      if (notFound.length > 0) setShowNote(notInModelNote);
      else if (located.length === 0) {
        setShowNote(`${name} has no mesh and nothing with a mesh inside it, so there is nothing to show.`);
      }
      return located;
    } catch (failure) {
      if (choice === latestShow.current) setShowError(failureText(failure));
      return [];
    }
  };

  const showElement = async (id: string, texts: ElementTexts) => {
    const located = await locate(service, id, texts);
    if (located.length === 0) return;
    useElementStore.getState().selectElement(id, {
      additive: false,
      fromScene: false,
      contents: located.map((row) => row.id),
    });
    flyToElements(located);
  };

  const flyToElementOfVersion = async (versionId: string, id: string, texts: ElementTexts) => {
    const located = await locate(new TiletopiaElementService(versionId), id, texts);
    if (located.length === 0) return;
    // the element store has the ids of the open version only
    useElementStore.getState().clearSelection();
    flyToElements(located);
  };

  return { showElement, flyToElementOfVersion, showNote, showError };
}
