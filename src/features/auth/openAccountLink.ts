import { notifications } from '@mantine/notifications';
import { useAccountDialogStore } from './accountDialog';
import type { AccountLink } from './accountLink';
import { restoreMapBeforeSignOn } from './mapBeforeSignOn';
import type { StartedSignOn } from './startedSignOn';
import { useAuthStore } from './store';
import { openInvitation } from './waitingInvitation';

function openSignIn(notice: string): void {
  useAccountDialogStore.getState().open({ kind: 'sign-in', view: 'login', notice });
}

function openSignOnResult(code: string, started: StartedSignOn | null): void {
  if (started === null) {
    openSignIn('This sign-on was started in another window. Start it again here.');
    return;
  }
  const { verifier, purpose } = started;
  useAccountDialogStore
    .getState()
    .open({ kind: purpose === 'connect' ? 'connect-sign-on' : 'finish-sign-on', code, verifier });
}

function showProviderRefusal(error: string): void {
  const notice =
    error === 'access_denied'
      ? 'The single sign-on was cancelled.'
      : 'The sign-on provider answered with an error. Try again.';
  if (!useAuthStore.getState().loggedIn) {
    openSignIn(notice);
    return;
  }
  notifications.show({ title: 'Single sign-on not connected', message: notice, color: 'red' });
}

async function restoreMap(started: StartedSignOn): Promise<void> {
  try {
    await restoreMapBeforeSignOn(started.keptMapId);
  } catch (failure) {
    console.warn('could not read the map kept before the sign-on', failure);
    notifications.show({
      title: 'Map not restored',
      message: 'This browser did not return the map that was on screen before the sign-on.',
      color: 'red',
    });
  }
}

export async function openAccountLink(
  link: AccountLink | null,
  started: StartedSignOn | null,
): Promise<void> {
  if (started) await restoreMap(started);
  switch (link?.parameter) {
    case 'sso_code':
      openSignOnResult(link.value, started);
      break;
    case 'sso_error':
      showProviderRefusal(link.value);
      break;
    case 'password_reset':
      useAccountDialogStore.getState().open({ kind: 'password-reset', token: link.value });
      break;
    case 'invitation':
      openInvitation(link.value);
      break;
  }
}
