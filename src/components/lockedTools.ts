import { useCallback } from 'react';
import { openLogin, useAccountDialogStore } from '../features/auth/accountDialog';
import { useAuthStore } from '../features/auth/store';
import { useLiveStore } from '../live/liveStore';
import { useAppStore } from '../store/app';
import type { ToolMenuItem } from './toolMenus';

export const LOCKED_TOOL_HINT = 'Log in to use this';

export function useToolLocks(): (item: ToolMenuItem) => boolean {
  const isLoggedOut = useAuthStore((s) => s.token === null);
  const isGuest = useLiveStore((s) => s.guest);
  return useCallback(({ needsAccount }) => needsAccount === true && isLoggedOut && !isGuest, [isLoggedOut, isGuest]);
}

export function openToolAfterLogin(panel: ToolMenuItem['panel']): void {
  openLogin();
  const stopWatching = useAccountDialogStore.subscribe(({ dialog }) => {
    if (dialog !== null) return;
    stopWatching();
    if (useAuthStore.getState().token !== null) useAppStore.getState().setActivePanel(panel);
  });
}
