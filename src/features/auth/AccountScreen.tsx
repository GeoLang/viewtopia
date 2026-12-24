import { useCallback, useEffect, useState } from 'react';
import { Button, Center, Group, Loader, PasswordInput, Stack, Table, Tabs, Text, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { type Account, changePassword, readAccount, type SignInMethods } from './accountApi';
import { type AccountTab, useAccountDialogStore } from './accountDialog';
import { AccessTokens } from './AccessTokens';
import { AccountForm, NewPasswordInput, Refusal, refusalText } from './AccountForm';
import { logOut } from './logOut';
import { OrganizationSettings } from './OrganizationSettings';
import { SingleSignOnButton, useSignInMethods } from './SignInForms';

function PasswordSection() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  return (
    <Stack gap="xs" maw={360}>
      <Title order={5}>Password</Title>
      <AccountForm
        submitLabel="Change password"
        onSubmit={async () => {
          await changePassword(current, next);
          setCurrent('');
          setNext('');
          notifications.show({
            title: 'Password changed',
            message: 'Every other session of this account is logged out.',
            color: 'green',
          });
        }}
      >
        <PasswordInput
          label="Current password"
          autoComplete="current-password"
          required
          withAsterisk={false}
          value={current}
          onChange={(event) => setCurrent(event.currentTarget.value)}
        />
        <NewPasswordInput label="New password" value={next} onChange={setNext} />
      </AccountForm>
    </Stack>
  );
}

function SignOnSection({
  account,
  provider,
}: {
  account: Account;
  provider: NonNullable<SignInMethods['single_sign_on']>;
}) {
  return (
    <Stack gap="xs" maw={360}>
      <Title order={5}>Single sign-on</Title>
      {account.has_single_sign_on ? (
        <Text size="sm">This account is connected to {provider.name}.</Text>
      ) : (
        <SingleSignOnButton
          label={`Connect ${provider.name}`}
          startPath={provider.start}
          purpose="connect"
        />
      )}
    </Stack>
  );
}

function AccountDetails({ account, methods }: { account: Account; methods: SignInMethods }) {
  const facts = [
    ['Name', account.name],
    ['Email', account.email],
    ['Role on this server', account.role],
    ['Last login', account.last_login ? new Date(account.last_login).toLocaleString() : 'Never'],
  ];
  const provider = methods.single_sign_on;
  // tiletopia asks for the password before it connects an identity
  const canConnect = account.has_password && methods.password;
  return (
    <Stack gap="lg">
      <Table withRowBorders={false} verticalSpacing={4} horizontalSpacing={0}>
        <Table.Tbody>
          {facts.map(([label, value]) => (
            <Table.Tr key={label}>
              <Table.Td w={160}>
                <Text size="sm" c="dimmed">{label}</Text>
              </Table.Td>
              <Table.Td>
                <Text size="sm" style={{ overflowWrap: 'anywhere' }}>{value}</Text>
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      {canConnect && <PasswordSection />}
      {provider && (account.has_single_sign_on || canConnect) && (
        <SignOnSection account={account} provider={provider} />
      )}
      <Stack gap="xs">
        <Title order={5}>Sessions</Title>
        <Group gap="xs">
          <Button variant="default" onClick={() => void logOut('here')}>
            Log out
          </Button>
          <Button variant="light" color="red" onClick={() => void logOut('everywhere')}>
            Log out everywhere
          </Button>
        </Group>
      </Stack>
    </Stack>
  );
}

function asTab(value: string | null): AccountTab {
  return value === 'organization' || value === 'access-tokens' ? value : 'account';
}

export function AccountScreen({ tab }: { tab: AccountTab }) {
  const open = useAccountDialogStore((s) => s.open);
  const { methods } = useSignInMethods();
  const [account, setAccount] = useState<Account | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setAccount(await readAccount());
      setRefusal(null);
    } catch (failure) {
      setRefusal(refusalText(failure));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  if (refusal) return <Refusal>{refusal}</Refusal>;
  if (!account || !methods) {
    return (
      <Center py="xl">
        <Loader size="sm" color="violet" />
      </Center>
    );
  }
  return (
    <Tabs
      value={tab}
      onChange={(value) => open({ kind: 'account', tab: asTab(value) })}
      keepMounted={false}
      color="violet"
    >
      <Tabs.List mb="md">
        <Tabs.Tab value="account">Account</Tabs.Tab>
        <Tabs.Tab value="organization">Organization</Tabs.Tab>
        <Tabs.Tab value="access-tokens">Access tokens</Tabs.Tab>
      </Tabs.List>
      <Tabs.Panel value="account">
        <AccountDetails account={account} methods={methods} />
      </Tabs.Panel>
      <Tabs.Panel value="organization">
        <OrganizationSettings account={account} methods={methods} onAccountChange={reload} />
      </Tabs.Panel>
      <Tabs.Panel value="access-tokens">
        <AccessTokens />
      </Tabs.Panel>
    </Tabs>
  );
}
