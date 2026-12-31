import { useState } from 'react';
import { useElementStore } from '../features/elements/store';

export function useModelTab(firstTab: string) {
  const [tab, setTab] = useState<string | null>(firstTab);
  const openTab = (next: string | null) => {
    useElementStore.getState().setColorById(null);
    useElementStore.getState().clearSelection();
    setTab(next);
  };
  return { tab, openTab };
}
