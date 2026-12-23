import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Group,
  Menu,
  ScrollArea,
  Tabs,
  Text,
  Tooltip,
  UnstyledButton,
  useMantineColorScheme,
} from '@mantine/core';
import {
  IconAdjustments,
  IconBroadcast,
  IconChevronDown,
  IconChevronUp,
  IconClick,
  IconClockHour4,
  IconDownload,
  IconGlobe,
  IconLayoutNavbarCollapse,
  IconLogout,
  IconMaximize,
  IconMessage,
  IconMessageChatbot,
  IconMinimize,
  IconMoon,
  IconPlug,
  IconRuler,
  IconSchool,
  IconSettings,
  IconShare,
  IconSun,
} from '@tabler/icons-react';
import { useElementSize, useLocalStorage, useMediaQuery } from '@mantine/hooks';
import { useState, type ReactNode } from 'react';
import { useFullscreen } from '../hooks/useFullscreen';
import { useAppStore, type ToolPanel } from '../store/app';
import { toggleInspectPanel } from '../store/featurePicker';
import { useSpaceTimeStore } from '../features/spacetime/store';
import { useLiveStore, useViewOnlyLive } from '../live/liveStore';
import { MOBILE_QUERY } from '../theme';
import { OfflineIndicator } from '../offline/OfflineIndicator';
import { ProjectSwitcher } from '../projects/ProjectSwitcher';
import { AuthControl } from '../features/auth/AuthControl';
import { confirmLeaveLiveMap, LiveSessionControl } from '../live/LiveSessionControl';
import { LiveComments } from '../live/LiveComments';
import { LivePeers } from '../live/LivePeers';
import { LiveShareDialog } from '../live/LiveShareDialog';
import { LiveUndo } from '../live/LiveUndo';
import { NotificationsBell } from '../live/NotificationsBell';
import { getPlugins, usePluginRegistryVersion } from '../plugins/registry';
import { FlyToSearch } from './FlyToSearch';
import { exportMapPng } from './mapExport';
import { TOOL_MENU_GROUPS, type ToolMenuItem } from './toolMenus';
import { RendererTabs, SiteRankingButton } from './PhoneToolbar';

export const HEADER_ROW_HEIGHT = 48;
const TOOL_ROW_HEIGHT = 54;
const HEADER_GAP = 12;

interface HeaderTool {
  id: string;
  label: string;
  icon: ReactNode;
  run: () => void;
}

interface HeaderToolGroup {
  name: string;
  tools: HeaderTool[];
}

function useHeaderTools() {
  const togglePanel = useAppStore((s) => s.togglePanel);
  const toggleSpaceTime = useSpaceTimeStore((s) => s.togglePanel);
  const viewOnly = useViewOnlyLive();
  usePluginRegistryVersion();

  const tool = (id: string, label: string, icon: ReactNode, run: () => void): HeaderTool => ({
    id,
    label,
    icon,
    run,
  });
  const menuTool = (item: ToolMenuItem): HeaderTool => ({
    id: item.panel,
    label: item.label,
    icon: <item.icon size={18} />,
    run: () => togglePanel(item.panel),
  });

  const map: HeaderToolGroup = {
    name: 'Map',
    tools: [
      tool('measure', 'Measure', <IconRuler size={18} />, () => togglePanel('measure')),
      tool('featurePicker', 'Inspect', <IconClick size={18} />, toggleInspectPanel),
    ],
  };
  if (viewOnly) return { map, groups: [] };

  const extraTools: Record<string, HeaderTool> = {
    Actions: tool('export-png', 'Export PNG', <IconDownload size={18} />, exportMapPng),
    Analysis: tool('space-time', 'Space-Time', <IconClockHour4 size={18} />, toggleSpaceTime),
  };
  const groups = TOOL_MENU_GROUPS.filter(({ group }) => group !== 'More').map(
    ({ group, sections }): HeaderToolGroup => ({
      name: group,
      tools: [...sections.flat().map(menuTool), ...(group in extraTools ? [extraTools[group]] : [])],
    }),
  );
  const plugins = getPlugins().map(
    (plugin): HeaderTool => ({
      id: plugin.id,
      label: plugin.name,
      icon: plugin.icon ?? <IconPlug size={18} />,
      run: () => togglePanel(plugin.id as ToolPanel),
    }),
  );
  if (plugins.length > 0) {
    groups.push({ name: 'Plugins', tools: plugins });
  }
  return { map, groups };
}

function PlaceInWork() {
  const documentId = useLiveStore((s) => s.documentId);
  const documentName = useLiveStore((s) => s.document.meta.name) || 'Live map';
  const connection = useLiveStore((s) => s.connection);
  const viewOnly = useViewOnlyLive();
  return (
    <Group h={HEADER_ROW_HEIGHT} gap="xs" wrap="nowrap" style={{ flexShrink: 0 }}>
      <IconGlobe size={20} style={{ color: 'var(--mantine-color-violet-4)', flexShrink: 0 }} />
      <ProjectSwitcher />
      {documentId ? (
        <>
          <Menu shadow="md" width={200} position="bottom-start">
            <Menu.Target>
              <Button
                size="xs"
                variant="default"
                data-testid="live-document-name"
                leftSection={<IconBroadcast size={14} color={connection === 'open' ? 'var(--mantine-color-green-5)' : 'var(--mantine-color-yellow-5)'} />}
                rightSection={<IconChevronDown size={14} />}
              >
                {documentName}
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item leftSection={<IconLogout size={14} />} onClick={confirmLeaveLiveMap}>
                Leave this live map
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
          {viewOnly && <Badge size="sm" variant="light" color="gray">View only</Badge>}
          <LiveUndo />
        </>
      ) : (
        <LiveSessionControl />
      )}
    </Group>
  );
}

function PreferencesMenu() {
  const { colorScheme, toggleColorScheme } = useMantineColorScheme();
  const togglePanel = useAppStore((s) => s.togglePanel);
  const toggleUiHidden = useAppStore((s) => s.toggleUiHidden);
  const setChatMode = useAppStore((s) => s.setChatMode);
  const viewOnly = useViewOnlyLive();
  const dark = colorScheme === 'dark';
  return (
    <Menu shadow="md" width={200} position="bottom-end">
      <Menu.Target>
        <Tooltip label="Preferences">
          <ActionIcon aria-label="Preferences" variant="subtle" color="gray">
            <IconAdjustments size={18} />
          </ActionIcon>
        </Tooltip>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item leftSection={dark ? <IconSun size={14} /> : <IconMoon size={14} />} onClick={toggleColorScheme}>
          {dark ? 'Light theme' : 'Dark theme'}
        </Menu.Item>
        <Menu.Item leftSection={<IconLayoutNavbarCollapse size={14} />} rightSection={<Text size="xs" c="dimmed">Ctrl+.</Text>} onClick={toggleUiHidden}>
          Map only
        </Menu.Item>
        {!viewOnly && (
          <>
            <Menu.Item leftSection={<IconMessageChatbot size={14} />} onClick={() => setChatMode(true)}>
              Chat-only mode
            </Menu.Item>
            <Menu.Divider />
            <Menu.Item leftSection={<IconPlug size={14} />} onClick={() => togglePanel('pluginManager')}>
              Plugin Manager
            </Menu.Item>
            <Menu.Item leftSection={<IconSchool size={14} />} onClick={() => togglePanel('tour')}>
              Tour
            </Menu.Item>
          </>
        )}
      </Menu.Dropdown>
    </Menu>
  );
}

function PeopleAndAccount() {
  const documentId = useLiveStore((s) => s.documentId);
  const guest = useLiveStore((s) => s.guest);
  const togglePanel = useAppStore((s) => s.togglePanel);
  const settingsOpen = useAppStore((s) => s.activePanel === 'settings');
  const navOpened = useAppStore((s) => s.navOpened);
  const toggleNav = useAppStore((s) => s.toggleNav);
  const viewOnly = useViewOnlyLive();
  const [shareOpen, setShareOpen] = useState(false);
  const chatLabel = navOpened ? 'Hide chat' : 'Show chat';
  return (
    <Group h={HEADER_ROW_HEIGHT} gap="xs" wrap="nowrap" ml="auto" style={{ flexShrink: 0 }}>
      {documentId && <LivePeers />}
      {documentId && <LiveComments />}
      <NotificationsBell />
      <OfflineIndicator />
      {!guest && (
        <Button
          size="xs"
          color="violet"
          aria-label={documentId ? 'Share this live map' : 'Share'}
          leftSection={<IconShare size={14} />}
          onClick={() => (documentId ? setShareOpen(true) : togglePanel('shareLink'))}
        >
          Share
        </Button>
      )}
      {documentId && (
        <LiveShareDialog documentId={documentId} opened={shareOpen} onClose={() => setShareOpen(false)} />
      )}
      {!viewOnly && (
        <Tooltip label={`${chatLabel} (Ctrl+B)`}>
          <Button
            size="xs"
            variant={navOpened ? 'filled' : 'light'}
            color="violet"
            aria-label={chatLabel}
            leftSection={<IconMessage size={14} />}
            onClick={toggleNav}
          >
            Chat
          </Button>
        </Tooltip>
      )}
      {!viewOnly && (
        // an open mantine tooltip takes the escape that closes the panel
        <Tooltip label="Settings" opened={settingsOpen ? false : undefined}>
          <ActionIcon aria-label="Settings" variant="subtle" color="gray" onClick={() => togglePanel('settings')}>
            <IconSettings size={18} />
          </ActionIcon>
        </Tooltip>
      )}
      <PreferencesMenu />
      <AuthControl />
    </Group>
  );
}

function RibbonButton({ label, icon, active = false, onClick }: { label: string; icon: ReactNode; active?: boolean; onClick: () => void }) {
  return (
    <UnstyledButton onClick={onClick} miw={64} px={6} py={4} bg={active ? 'violet.7' : undefined} style={{ borderRadius: 6, textAlign: 'center', whiteSpace: 'nowrap', flexShrink: 0 }}>
      <Box c={active ? 'white' : 'gray.3'} h={20}>{icon}</Box>
      <Text size="11px" lh="13px" c={active ? 'white' : 'gray.4'}>{label}</Text>
    </UnstyledButton>
  );
}

const FOLDED = '';

function RibbonHeader() {
  const { map, groups } = useHeaderTools();
  const activePanel = useAppStore((s) => s.activePanel);
  const toggleUiHidden = useAppStore((s) => s.toggleUiHidden);
  const { toggle: toggleFullscreen, fullscreen } = useFullscreen();
  const [openGroup, setOpenGroup] = useLocalStorage<string>({
    key: 'viewtopia-ribbon-open-group',
    defaultValue: 'Map',
    getInitialValueInEffect: false,
  });
  const all = [map, ...groups];
  const open = all.find((group) => group.name === openGroup);
  const foldLabel = open ? 'Fold the ribbon' : 'Unfold the ribbon';

  const row = useElementSize();
  const place = useElementSize();
  const tabs = useElementSize();
  const people = useElementSize();
  const tabsFit = place.width + tabs.width + people.width + 2 * HEADER_GAP <= row.width;

  return (
    <>
      <Box px="md">
        <Group ref={row.ref} style={{ columnGap: HEADER_GAP, rowGap: 0 }}>
          <Box ref={place.ref} style={{ flexShrink: 0 }}>
            <PlaceInWork />
          </Box>
          <Box style={{ order: tabsFit ? 0 : 1, flexBasis: tabsFit ? 'auto' : '100%' }}>
            <Group ref={tabs.ref} gap={4} wrap="nowrap" w="max-content">
              <Tabs value={open ? openGroup : null} onChange={(group) => setOpenGroup(group ?? FOLDED)} allowTabDeactivation color="violet">
                <Tabs.List style={{ flexWrap: 'nowrap' }}>
                  {all.map((group) => (
                    <Tabs.Tab key={group.name} value={group.name} px={8} py={8} fz="xs">{group.name}</Tabs.Tab>
                  ))}
                </Tabs.List>
              </Tabs>
              <Tooltip label={foldLabel}>
                <ActionIcon aria-label={foldLabel} aria-expanded={open !== undefined} variant="subtle" color="gray" onClick={() => setOpenGroup(open ? FOLDED : map.name)}>
                  {open ? <IconChevronUp size={16} /> : <IconChevronDown size={16} />}
                </ActionIcon>
              </Tooltip>
            </Group>
          </Box>
          <Box ref={people.ref} ml="auto" style={{ flexShrink: 0 }}>
            <PeopleAndAccount />
          </Box>
        </Group>
      </Box>
      {open && (
        <Group h={TOOL_ROW_HEIGHT} px="md" gap="sm" wrap="nowrap" bg="dark.7">
          <ScrollArea key={open.name} type="auto" scrollbars="x" scrollbarSize={10} flex={1} miw={0} data-testid="ribbon-tools">
            <Group h={TOOL_ROW_HEIGHT} gap={2} wrap="nowrap">
              {open.tools.map((tool) => (
                <RibbonButton key={tool.id} label={tool.label} icon={tool.icon} active={activePanel === tool.id} onClick={tool.run} />
              ))}
              {open === map && (
                <Group gap="sm" mx="sm" wrap="nowrap" style={{ flexShrink: 0 }}>
                  <RendererTabs />
                  <FlyToSearch />
                  <SiteRankingButton />
                </Group>
              )}
            </Group>
          </ScrollArea>
          <Group
            gap={2}
            px={2}
            wrap="nowrap"
            bg="dark.8"
            style={{ flexShrink: 0, border: '1px solid var(--mantine-color-dark-3)', borderRadius: 8 }}
          >
            <RibbonButton
              label={fullscreen ? 'Exit full' : 'Full screen'}
              icon={fullscreen ? <IconMinimize size={18} /> : <IconMaximize size={18} />}
              onClick={toggleFullscreen}
            />
            <Tooltip label="Hide the toolbars (Ctrl+.)">
              <Box display="flex">
                <RibbonButton label="Map only" icon={<IconLayoutNavbarCollapse size={18} />} onClick={toggleUiHidden} />
              </Box>
            </Tooltip>
          </Group>
        </Group>
      )}
    </>
  );
}

function PhoneHeader() {
  const { colorScheme, toggleColorScheme } = useMantineColorScheme();
  const { toggle: toggleFullscreen, fullscreen } = useFullscreen();
  const fullscreenLabel = fullscreen ? 'Exit full screen' : 'Full screen';
  return (
    <Group px="xs" style={{ columnGap: HEADER_GAP, rowGap: 0 }}>
      <Group h={HEADER_ROW_HEIGHT} gap="xs" wrap="nowrap" style={{ flexShrink: 0 }}>
        <IconGlobe size={20} style={{ color: 'var(--mantine-color-violet-4)' }} />
        <ProjectSwitcher />
        <LiveSessionControl />
        <NotificationsBell />
      </Group>
      <Group h={HEADER_ROW_HEIGHT} gap="xs" wrap="nowrap" ml="auto" style={{ flexShrink: 0 }}>
        <Tooltip label={fullscreenLabel}>
          <ActionIcon aria-label={fullscreenLabel} variant="subtle" color="gray" onClick={toggleFullscreen}>
            {fullscreen ? <IconMinimize size={16} /> : <IconMaximize size={16} />}
          </ActionIcon>
        </Tooltip>
        <Tooltip label="Toggle theme">
          <ActionIcon aria-label="Toggle theme" variant="subtle" color="gray" onClick={toggleColorScheme}>
            {colorScheme === 'dark' ? <IconSun size={16} /> : <IconMoon size={16} />}
          </ActionIcon>
        </Tooltip>
        <AuthControl />
      </Group>
    </Group>
  );
}

export function Header() {
  const isMobile = useMediaQuery(MOBILE_QUERY, false, { getInitialValueInEffect: false });
  return isMobile ? <PhoneHeader /> : <RibbonHeader />;
}
