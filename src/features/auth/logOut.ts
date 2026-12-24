import { notifications } from '@mantine/notifications';
import { useAccountDialogStore } from './accountDialog';
import { asSentence, refusalText } from './AccountForm';
import { useAuthStore } from './store';

export async function logOut(scope: 'here' | 'everywhere'): Promise<void> {
  useAccountDialogStore.getState().close();
  try {
    await useAuthStore.getState().signOut(scope);
    notifications.show({
      title: 'Logged out',
      message: scope === 'everywhere' ? 'Every session of your account ended.' : '',
      color: 'gray',
    });
  } catch (failure) {
    const sessions = scope === 'everywhere' ? 'Your other sessions are' : 'The session is';
    notifications.show({
      title: 'Logged out in this browser only',
      message: `${asSentence(refusalText(failure))} ${sessions} still open on the server. Log in again and repeat it.`,
      color: 'red',
      autoClose: false,
    });
  }
}
