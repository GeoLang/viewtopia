import { useAccountDialogStore } from './accountDialog';
import { useAuthStore } from './store';

const WAITING_KEY = 'viewtopia-waiting-invitation';

export function forgetWaitingInvitation(): void {
  sessionStorage.removeItem(WAITING_KEY);
}

export function openInvitation(token: string): void {
  // single sign-on leaves this page before the invitation is answered
  sessionStorage.setItem(WAITING_KEY, token);
  const { open } = useAccountDialogStore.getState();
  if (useAuthStore.getState().loggedIn) {
    open({ kind: 'invitation', token });
    return;
  }
  open({
    kind: 'sign-in',
    view: 'login',
    notice: 'Log in or create an account to answer the invitation.',
  });
}

export function openWaitingInvitation(): boolean {
  const token = sessionStorage.getItem(WAITING_KEY);
  if (token === null) return false;
  openInvitation(token);
  return true;
}
