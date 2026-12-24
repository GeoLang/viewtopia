import { useEffect, useState } from 'react';
import {
  Alert,
  Anchor,
  Button,
  Center,
  Divider,
  Group,
  Loader,
  PasswordInput,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { type AccountDialog, useAccountDialogStore } from './accountDialog';
import { readSignInMethods, sendPasswordLink, type SignInMethods } from './accountApi';
import { AccountForm, asSentence, NewPasswordInput, Refusal, refusalText } from './AccountForm';
import { startSingleSignOn } from './singleSignOn';
import { useAuthStore } from './store';
import { openWaitingInvitation } from './waitingInvitation';

type SignInDialog = Extract<AccountDialog, { kind: 'sign-in' }>;

// a server that does not answer the methods route can still take a password
const PASSWORD_ONLY: SignInMethods = {
  password: true,
  signup: true,
  password_reset_email: false,
  single_sign_on: null,
};

export function useSignInMethods(): { methods: SignInMethods | null; refusal: string | null } {
  const [methods, setMethods] = useState<SignInMethods | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    readSignInMethods()
      .then((read) => {
        if (!stale) setMethods(read);
      })
      .catch((failure: unknown) => {
        if (stale) return;
        setRefusal(refusalText(failure));
        setMethods(PASSWORD_ONLY);
      });
    return () => {
      stale = true;
    };
  }, []);

  return { methods, refusal };
}

export function SingleSignOnButton({
  label,
  startPath,
  purpose,
}: {
  label: string;
  startPath: string;
  purpose: 'sign-in' | 'connect';
}) {
  const [leaving, setLeaving] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  return (
    <Stack gap="xs">
      <Button
        variant="default"
        loading={leaving}
        onClick={() => {
          setLeaving(true);
          setRefusal(null);
          startSingleSignOn(startPath, purpose).catch((failure: unknown) => {
            setRefusal(refusalText(failure));
            setLeaving(false);
          });
        }}
      >
        {label}
      </Button>
      <Refusal>{refusal}</Refusal>
    </Stack>
  );
}

export function finishSignIn({ offersConnection = false } = {}): void {
  const { open, close } = useAccountDialogStore.getState();
  if (offersConnection) open({ kind: 'offer-connection' });
  else if (!openWaitingInvitation()) close();
}

function requireSignIn(signedIn: boolean): void {
  if (!signedIn) throw new Error(useAuthStore.getState().error ?? 'The server refused the sign-in.');
}

function LoginForm({ dialog, methods }: { dialog: SignInDialog; methods: SignInMethods }) {
  const open = useAccountDialogStore((s) => s.open);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { single_sign_on: provider } = methods;

  return (
    <Stack gap="sm">
      {provider && (
        <SingleSignOnButton
          label={`Log in with ${provider.name}`}
          startPath={provider.start}
          purpose="sign-in"
        />
      )}
      {provider && methods.password && <Divider label="or" labelPosition="center" />}
      {methods.password && (
        <AccountForm
          submitLabel="Login"
          onSubmit={async () => {
            requireSignIn(await useAuthStore.getState().login(email, password));
            finishSignIn({ offersConnection: dialog.offersConnection && provider !== null });
            notifications.show({ title: 'Signed in', message: email, color: 'green' });
          }}
        >
          <TextInput
            label="Email or username"
            name="username"
            autoComplete="username"
            required
            withAsterisk={false}
            autoFocus
            value={email}
            onChange={(event) => setEmail(event.currentTarget.value)}
          />
          <PasswordInput
            label="Password"
            name="password"
            autoComplete="current-password"
            required
            withAsterisk={false}
            value={password}
            onChange={(event) => setPassword(event.currentTarget.value)}
          />
        </AccountForm>
      )}
      <Group justify="center" gap="md">
        {methods.signup && (
          <Anchor component="button" size="sm" onClick={() => open({ ...dialog, view: 'register' })}>
            Create account
          </Anchor>
        )}
        {methods.password_reset_email && (
          <Anchor
            component="button"
            size="sm"
            onClick={() => open({ ...dialog, view: 'forgot-password' })}
          >
            Forgot password
          </Anchor>
        )}
      </Group>
      {methods.password && !methods.password_reset_email && (
        <Text size="xs" c="dimmed" ta="center">
          Forgot your password? Ask an admin of this server for a link.
        </Text>
      )}
    </Stack>
  );
}

function RegisterForm({ onBack }: { onBack: () => void }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  return (
    <AccountForm
      submitLabel="Create account"
      onBack={onBack}
      onSubmit={async () => {
        if (password !== confirmation) throw new Error('The passwords do not match.');
        requireSignIn(await useAuthStore.getState().register(name, email, password));
        finishSignIn();
        notifications.show({ title: 'Account created', message: 'You are signed in.', color: 'green' });
      }}
    >
      <TextInput
        label="Name"
        autoComplete="name"
        required
        withAsterisk={false}
        autoFocus
        value={name}
        onChange={(event) => setName(event.currentTarget.value)}
      />
      <TextInput
        label="Email"
        type="email"
        autoComplete="username"
        required
        withAsterisk={false}
        value={email}
        onChange={(event) => setEmail(event.currentTarget.value)}
      />
      <NewPasswordInput label="Password" value={password} onChange={setPassword} />
      <PasswordInput
        label="Confirm password"
        autoComplete="new-password"
        required
        withAsterisk={false}
        value={confirmation}
        onChange={(event) => setConfirmation(event.currentTarget.value)}
      />
    </AccountForm>
  );
}

function ForgotPasswordForm({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  if (sent) {
    return (
      <Stack gap="sm">
        <Text size="sm">
          If the address has an account, a mail with a link is on its way. The link works once,
          within an hour.
        </Text>
        <Button variant="default" onClick={onBack}>
          Back
        </Button>
      </Stack>
    );
  }
  return (
    <AccountForm
      submitLabel="Send link"
      onBack={onBack}
      onSubmit={async () => {
        await sendPasswordLink(email);
        setSent(true);
      }}
    >
      <TextInput
        label="Email"
        type="email"
        autoComplete="username"
        required
        withAsterisk={false}
        autoFocus
        value={email}
        onChange={(event) => setEmail(event.currentTarget.value)}
      />
    </AccountForm>
  );
}

export function SignInForms({ dialog }: { dialog: SignInDialog }) {
  const { methods, refusal } = useSignInMethods();
  const open = useAccountDialogStore((s) => s.open);
  const showLogin = () => open({ ...dialog, view: 'login' });

  if (methods === null) {
    return (
      <Center py="lg">
        <Loader size="sm" color="violet" />
      </Center>
    );
  }
  return (
    <Stack gap="sm">
      {dialog.notice && dialog.view === 'login' && (
        <Alert color="violet" variant="light" p="xs">
          {asSentence(dialog.notice)}
        </Alert>
      )}
      <Refusal>{refusal && `The sign-in methods could not be read: ${refusal}`}</Refusal>
      {dialog.view === 'login' && <LoginForm dialog={dialog} methods={methods} />}
      {dialog.view === 'register' && <RegisterForm onBack={showLogin} />}
      {dialog.view === 'forgot-password' && <ForgotPasswordForm onBack={showLogin} />}
    </Stack>
  );
}
