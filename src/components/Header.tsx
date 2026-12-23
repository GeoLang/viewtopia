import { Box, Group, ActionIcon, Tooltip } from '@mantine/core';
import {
  IconGlobe,
  IconMaximize,
  IconMessage,
  IconMessageChatbot,
  IconMinimize,
  IconMoon,
  IconSun,
} from '@tabler/icons-react';
import { useMantineColorScheme } from '@mantine/core';
import { useElementSize, useMediaQuery } from '@mantine/hooks';
import { useFullscreen } from '../hooks/useFullscreen';
import { useAppStore } from '../store/app';
import { useViewOnlyLive } from '../live/liveStore';
import { MOBILE_QUERY } from '../theme';
import { OfflineIndicator } from '../offline/OfflineIndicator';
import { ProjectSwitcher } from '../projects/ProjectSwitcher';
import { AuthControl } from '../features/auth/AuthControl';
import { LiveSessionControl } from '../live/LiveSessionControl';
import { NotificationsBell } from '../live/NotificationsBell';
import { ViewerToolbar } from './ViewerToolbar';

export const HEADER_ROW_HEIGHT = 48;
const HEADER_GAP = 12;

export function Header() {
  const { colorScheme, toggleColorScheme } = useMantineColorScheme();
  const { toggle: toggleFullscreen, fullscreen } = useFullscreen();
  const navOpened = useAppStore((s) => s.navOpened);
  const toggleNav = useAppStore((s) => s.toggleNav);
  const setChatMode = useAppStore((s) => s.setChatMode);
  const viewOnly = useViewOnlyLive();
  const isMobile = useMediaQuery(MOBILE_QUERY, false, {
    getInitialValueInEffect: false,
  });

  const row = useElementSize();
  const session = useElementSize();
  const toolbar = useElementSize();
  const account = useElementSize();
  const toolbarFits =
    session.width + toolbar.width + account.width + 2 * HEADER_GAP <= row.width;

  return (
    <Group
      px={isMobile ? 'xs' : 'md'}
      ref={row.ref}
      style={{ columnGap: HEADER_GAP, rowGap: 0 }}
    >
      <Group ref={session.ref} h={HEADER_ROW_HEIGHT} gap="xs" wrap="nowrap" style={{ flexShrink: 0 }}>
        <IconGlobe size={20} style={{ color: 'var(--mantine-color-violet-4)' }} />
        <ProjectSwitcher />
        <LiveSessionControl />
        <NotificationsBell />
      </Group>

      {!isMobile && (
        <Box
          pb={toolbarFits ? 0 : 6}
          style={{
            order: toolbarFits ? 0 : 1,
            flexBasis: toolbarFits ? 'auto' : '100%',
            minWidth: 0,
            overflowX: 'auto',
          }}
        >
          <Box ref={toolbar.ref} w="max-content">
            <ViewerToolbar />
          </Box>
        </Box>
      )}

      <Group ref={account.ref} h={HEADER_ROW_HEIGHT} gap="xs" wrap="nowrap" ml="auto" style={{ flexShrink: 0 }}>
        {!isMobile && <OfflineIndicator />}

        {!isMobile && !viewOnly && (
          <Tooltip label={navOpened ? 'Hide chat (Ctrl+B)' : 'Show chat (Ctrl+B)'}>
            <ActionIcon
              aria-label={navOpened ? 'Hide chat' : 'Show chat'}
              variant={navOpened ? 'filled' : 'subtle'}
              color="violet"
              onClick={toggleNav}
            >
              <IconMessage size={16} />
            </ActionIcon>
          </Tooltip>
        )}

        {!isMobile && !viewOnly && (
          <Tooltip label="Chat-only mode">
            <ActionIcon
              aria-label="Chat-only mode"
              variant="subtle"
              color="violet"
              onClick={() => setChatMode(true)}
            >
              <IconMessageChatbot size={16} />
            </ActionIcon>
          </Tooltip>
        )}

        <Tooltip label={fullscreen ? 'Exit full screen' : 'Full screen'}>
          <ActionIcon
            aria-label={fullscreen ? 'Exit full screen' : 'Full screen'}
            variant="subtle"
            color="gray"
            onClick={toggleFullscreen}
          >
            {fullscreen ? <IconMinimize size={16} /> : <IconMaximize size={16} />}
          </ActionIcon>
        </Tooltip>

        <Tooltip label="Toggle theme">
          <ActionIcon
            aria-label="Toggle theme"
            variant="subtle"
            color="gray"
            onClick={toggleColorScheme}
          >
            {colorScheme === 'dark' ? (
              <IconSun size={16} />
            ) : (
              <IconMoon size={16} />
            )}
          </ActionIcon>
        </Tooltip>

        <AuthControl />
      </Group>
    </Group>
  );
}
