import { useEffect, useRef, useState } from 'react';
import { Button, Center, Loader, PasswordInput, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { LIVE_DOCUMENT_PARAM } from '../../live/api';
import { useLiveStore } from '../../live/liveStore';
import {
  acceptOrganizationInvitation,
  connectSignOn,
  previewOrganizationInvitation,
  resetPassword,
} from './accountApi';
import { useAccountDialogStore } from './accountDialog';
import { AccountForm, NewPasswordInput, Refusal, refusalText } from './AccountForm';
import { AccountRequestError } from './accountRequest';
import { finishSignIn, SingleSignOnButton, useSignInMethods } from './SignInForms';
import { useAuthStore } from './store';
import { forgetWaitingInvitation } from './waitingInvitation';

function joinLiveMapInUrl(): void {
  const documentId = new URLSearchParams(location.search).get(LIVE_DOCUMENT_PARAM);
  if (documentId !== null) useLiveStore.getState().connect({ documentId });
}

export function FinishSignOn({ code, verifier }: { code: string; verifier: string }) {
  const open = useAccountDialogStore((s) => s.open);
  const sent = useRef(false);

  useEffect(() => {
    // react strict mode runs effects twice, and tiletopia takes a code once
    if (sent.current) return;
    sent.current = true;
    useAuthStore
      .getState()
      .exchangeSignOnCode(code, verifier)
      .then(() => {
        joinLiveMapInUrl();
        finishSignIn();
        notifications.show({
          title: 'Signed in',
          message: useAuthStore.getState().user?.email ?? '',
          color: 'green',
        });
      })
      .catch((failure: unknown) => {
        const accountExists =
          failure instanceof AccountRequestError && failure.code === 'account_exists';
        open({
          kind: 'sign-in',
          view: 'login',
          notice: accountExists
            ? 'An account with this email address already exists. Log in with its password, then you can connect single sign-on.'
            : refusalText(failure),
          offersConnection: accountExists,
        });
      });
  }, [code, verifier, open]);

  return (
    <Center py="lg">
      <Loader size="sm" color="violet" />
    </Center>
  );
}

export function OfferConnection() {
  const { methods } = useSignInMethods();
  const provider = methods?.single_sign_on;
  if (!provider) return null;
  return (
    <Stack gap="sm">
      <Text size="sm">
        You are logged in. Connect {provider.name} to this account, and you can log in with either.
      </Text>
      <SingleSignOnButton
        label={`Connect ${provider.name}`}
        startPath={provider.start}
        purpose="connect"
      />
      <Button variant="subtle" color="gray" onClick={() => finishSignIn()}>
        Not now
      </Button>
    </Stack>
  );
}

export function ConnectSignOnForm({ code, verifier }: { code: string; verifier: string }) {
  const [password, setPassword] = useState('');
  return (
    <AccountForm
      submitLabel="Connect"
      onSubmit={async () => {
        await connectSignOn({ code, verifier, password });
        finishSignIn();
        notifications.show({
          title: 'Single sign-on connected',
          message: 'You can log in with it from now on.',
          color: 'green',
        });
      }}
    >
      <Text size="sm">Confirm with the password of this account, within a minute.</Text>
      <PasswordInput
        label="Password"
        autoComplete="current-password"
        required
        withAsterisk={false}
        autoFocus
        value={password}
        onChange={(event) => setPassword(event.currentTarget.value)}
      />
    </AccountForm>
  );
}

export function PasswordResetForm({ token }: { token: string }) {
  const open = useAccountDialogStore((s) => s.open);
  const [password, setPassword] = useState('');
  return (
    <AccountForm
      submitLabel="Save password"
      onSubmit={async () => {
        await resetPassword(token, password);
        open({
          kind: 'sign-in',
          view: 'login',
          notice: 'Your password is changed. Log in with the new one.',
        });
      }}
    >
      <NewPasswordInput label="New password" value={password} onChange={setPassword} />
    </AccountForm>
  );
}

type Preview = Awaited<ReturnType<typeof previewOrganizationInvitation>>;

export function InvitationForm({ token }: { token: string }) {
  const { open, close } = useAccountDialogStore();
  const [invitation, setInvitation] = useState<Preview | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    previewOrganizationInvitation(token)
      .then((read) => {
        if (!stale) setInvitation(read);
      })
      .catch((failure: unknown) => {
        if (!stale) setRefusal(refusalText(failure));
      });
    return () => {
      stale = true;
    };
  }, [token]);

  if (refusal) return <Refusal>{refusal}</Refusal>;
  if (!invitation) {
    return (
      <Center py="lg">
        <Loader size="sm" color="violet" />
      </Center>
    );
  }
  const { organization_name: name, role } = invitation;
  return (
    <AccountForm
      submitLabel="Join"
      backLabel="Not now"
      onBack={() => {
        forgetWaitingInvitation();
        close();
      }}
      onSubmit={async () => {
        await acceptOrganizationInvitation(token);
        forgetWaitingInvitation();
        open({ kind: 'account', tab: 'organization' });
        notifications.show({ title: 'Organization joined', message: name, color: 'green' });
      }}
    >
      <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
        You are invited to {name} as {role === 'owner' ? 'an owner' : 'a member'}.
      </Text>
      <Text size="sm" c="dimmed">
        Assets you upload while you are a member stay with the organization when you leave.
      </Text>
    </AccountForm>
  );
}
