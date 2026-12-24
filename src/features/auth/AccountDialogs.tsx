import { Modal } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { MOBILE_QUERY } from '../../theme';
import { type AccountDialog, type SignInView, useAccountDialogStore } from './accountDialog';
import { AccountScreen } from './AccountScreen';
import {
  ConnectSignOnForm,
  FinishSignOn,
  InvitationForm,
  OfferConnection,
  PasswordResetForm,
} from './LinkForms';
import { SignInForms } from './SignInForms';
import { forgetWaitingInvitation } from './waitingInvitation';

const SIGN_IN_TITLES: Record<SignInView, string> = {
  login: 'Login',
  register: 'Create account',
  'forgot-password': 'Forgot password',
};

const TITLES: Record<Exclude<AccountDialog['kind'], 'sign-in'>, string> = {
  'finish-sign-on': 'Signing you in',
  'offer-connection': 'Connect single sign-on',
  'connect-sign-on': 'Connect single sign-on',
  'password-reset': 'New password',
  invitation: 'Invitation',
  account: 'Your account',
};

function DialogContent({ dialog }: { dialog: AccountDialog }) {
  switch (dialog.kind) {
    case 'sign-in':
      return <SignInForms dialog={dialog} />;
    case 'finish-sign-on':
      return <FinishSignOn code={dialog.code} verifier={dialog.verifier} />;
    case 'offer-connection':
      return <OfferConnection />;
    case 'connect-sign-on':
      return <ConnectSignOnForm code={dialog.code} verifier={dialog.verifier} />;
    case 'password-reset':
      return <PasswordResetForm token={dialog.token} />;
    case 'invitation':
      return <InvitationForm token={dialog.token} />;
    case 'account':
      return <AccountScreen tab={dialog.tab} />;
  }
}

export function AccountDialogs() {
  const { dialog, close } = useAccountDialogStore();
  const isMobile = useMediaQuery(MOBILE_QUERY, false, { getInitialValueInEffect: false });
  if (dialog === null) return null;
  const isAccountScreen = dialog.kind === 'account';
  return (
    <Modal
      opened
      onClose={() => {
        if (dialog.kind === 'invitation') forgetWaitingInvitation();
        close();
      }}
      title={dialog.kind === 'sign-in' ? SIGN_IN_TITLES[dialog.view] : TITLES[dialog.kind]}
      centered={!isAccountScreen}
      size={isAccountScreen ? 'xl' : 'sm'}
      fullScreen={isAccountScreen && isMobile}
      closeOnClickOutside={false}
    >
      <DialogContent dialog={dialog} />
    </Modal>
  );
}
