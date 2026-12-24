import { useEffect } from 'react';
import { ActionIcon, Button, Menu, Tooltip } from '@mantine/core';
import { IconBuilding, IconKey, IconLogout, IconSettings, IconUser } from '@tabler/icons-react';
import { isEmbedRequested } from '../../lib/embedMode';
import { useEntryPointStore } from '../../onboarding/entryPoints';
import { useAccountDialogStore } from './accountDialog';
import { AccountDialogs } from './AccountDialogs';
import { takeAccountLink } from './accountLink';
import { logOut } from './logOut';
import { openAccountLink } from './openAccountLink';
import { useAuthStore } from './store';

function openPastedAccountLink(): void {
  void openAccountLink(takeAccountLink(), null);
}

function AccountMenu() {
  const user = useAuthStore((s) => s.user);
  const open = useAccountDialogStore((s) => s.open);
  return (
    <Menu shadow="md" width={220} position="bottom-end">
      <Menu.Target>
        <Tooltip label={user?.name || user?.email || 'Account'}>
          <ActionIcon aria-label="Account" variant="subtle" color="violet">
            <IconUser size={16} />
          </ActionIcon>
        </Tooltip>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label style={{ overflowWrap: 'anywhere' }}>
          {user?.name || 'User'}
          {user?.email ? ` · ${user.email}` : ''}
        </Menu.Label>
        <Menu.Item
          leftSection={<IconSettings size={14} />}
          onClick={() => open({ kind: 'account', tab: 'account' })}
        >
          Your account
        </Menu.Item>
        <Menu.Item
          leftSection={<IconBuilding size={14} />}
          onClick={() => open({ kind: 'account', tab: 'organization' })}
        >
          Organization
        </Menu.Item>
        <Menu.Item
          leftSection={<IconKey size={14} />}
          onClick={() => open({ kind: 'account', tab: 'access-tokens' })}
        >
          Access tokens
        </Menu.Item>
        <Menu.Divider />
        <Menu.Item leftSection={<IconLogout size={14} />} onClick={() => void logOut('here')}>
          Log out
        </Menu.Item>
        <Menu.Item
          color="red"
          leftSection={<IconLogout size={14} />}
          onClick={() => void logOut('everywhere')}
        >
          Log out everywhere
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

export function AuthControl() {
  const loggedIn = useAuthStore((s) => s.loggedIn);
  const open = useAccountDialogStore((s) => s.open);

  const requestedEntryPoint = useEntryPointStore((s) => s.requested);
  useEffect(() => {
    if (requestedEntryPoint !== 'create-account' && requestedEntryPoint !== 'log-in') return;
    useEntryPointStore.getState().consume(requestedEntryPoint);
    open({ kind: 'sign-in', view: requestedEntryPoint === 'create-account' ? 'register' : 'login' });
  }, [requestedEntryPoint, open]);

  useEffect(() => {
    window.addEventListener('hashchange', openPastedAccountLink);
    return () => window.removeEventListener('hashchange', openPastedAccountLink);
  }, []);

  // the header stays mounted, hidden, in an embed
  if (isEmbedRequested()) return null;
  return (
    <>
      {loggedIn ? (
        <AccountMenu />
      ) : (
        <Button
          size="xs"
          variant="light"
          color="violet"
          aria-label="Login"
          onClick={() => open({ kind: 'sign-in', view: 'login' })}
        >
          Log in
        </Button>
      )}
      <AccountDialogs />
    </>
  );
}
