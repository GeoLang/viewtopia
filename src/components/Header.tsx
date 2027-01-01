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
  IconDots,
  IconDownload,
  IconGlobe,
  IconLayoutNavbarCollapse,
  IconLock,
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
import { useLayoutEffect, useRef, useState, type ComponentPropsWithRef, type ReactNode } from 'react';
import { useFullscreen } from '../hooks/useFullscreen';
import { HAS_SERVER } from '../lib/deployment';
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
import { NotificationsBell } from '../live/NotificationsBell';
import { getPlugins, usePluginRegistryVersion } from '../plugins/registry';
import { FlyToSearch } from './FlyToSearch';
import { exportMapPng } from './mapExport';
import { AVAILABLE_TOOL_GROUPS } from './availableTools';
import { LOCKED_TOOL_HINT, openToolAfterLogin, useToolLocks } from './lockedTools';
import type { ToolMenuItem } from './toolMenus';
import { UndoRedo } from './UndoRedo';
import { RendererTabs, SiteRankingButton } from './PhoneToolbar';

export const HEADER_ROW_HEIGHT = 48;
const TOOL_ROW_HEIGHT = 54;
const HEADER_GAP = 12;
const RIBBON_BUTTON_MIN_WIDTH = 64;
const RIBBON_BUTTON_GAP = 2;

interface HeaderTool {
  id: string;
  label: string;
  icon: ReactNode;
  run: () => void;
  isLocked?: boolean;
}

interface HeaderToolGroup {
  name: string;
  tools: HeaderTool[];
}

function useHeaderTools() {
  const togglePanel = useAppStore((s) => s.togglePanel);
  const toggleSpaceTime = useSpaceTimeStore((s) => s.togglePanel);
  const viewOnly = useViewOnlyLive();
  const isLocked = useToolLocks();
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
    run: () => (isLocked(item) ? openToolAfterLogin(item.panel) : togglePanel(item.panel)),
    isLocked: isLocked(item),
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
  const groups = AVAILABLE_TOOL_GROUPS.filter(({ group }) => group !== 'More').map(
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

function ViewerName() {
  return (
    <Group h={HEADER_ROW_HEIGHT} gap="xs" wrap="nowrap" style={{ flexShrink: 0 }}>
      <IconGlobe size={20} style={{ color: 'var(--mantine-color-violet-4)', flexShrink: 0 }} />
      <Text size="sm" fw={600}>
        ViewTopia
      </Text>
      <UndoRedo />
    </Group>
  );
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
        </>
      ) : (
        <LiveSessionControl />
      )}
      <UndoRedo />
    </Group>
  );
}

function PreferencesMenu() {
  const { colorScheme, toggleColorScheme } = useMantineColorScheme();
  const togglePanel = useAppStore((s) => s.togglePanel);
  const toggleUiHidden = useAppStore((s) => s.toggleUiHidden);
  const setChatMode = useAppStore((s) => s.setChatMode);
  const viewOnly = useViewOnlyLive();
  const { toggle: toggleFullscreen, fullscreen } = useFullscreen();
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
        <Menu.Item leftSection={fullscreen ? <IconMinimize size={14} /> : <IconMaximize size={14} />} onClick={toggleFullscreen}>
          {fullscreen ? 'Exit full screen' : 'Full screen'}
        </Menu.Item>
        <Menu.Item leftSection={<IconLayoutNavbarCollapse size={14} />} rightSection={<Text size="xs" c="dimmed">Ctrl+.</Text>} onClick={toggleUiHidden}>
          Map only
        </Menu.Item>
        {!viewOnly && (
          <>
            {HAS_SERVER && (
              <Menu.Item leftSection={<IconMessageChatbot size={14} />} onClick={() => setChatMode(true)}>
                Chat-only mode
              </Menu.Item>
            )}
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
      {HAS_SERVER && <NotificationsBell />}
      {HAS_SERVER && <OfflineIndicator />}
      {HAS_SERVER && !guest && (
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
      {HAS_SERVER && !viewOnly && (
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
      {HAS_SERVER && <AuthControl />}
    </Group>
  );
}

function RibbonButton({ label, icon, active = false, isLocked = false, ...button }: { label: string; icon: ReactNode; active?: boolean; isLocked?: boolean } & ComponentPropsWithRef<'button'>) {
  const ribbonButton = (
    <UnstyledButton {...button} aria-description={isLocked ? LOCKED_TOOL_HINT : undefined} miw={RIBBON_BUTTON_MIN_WIDTH} px={6} py={4} bg={active ? 'violet.7' : undefined} style={{ borderRadius: 6, textAlign: 'center', whiteSpace: 'nowrap', flexShrink: 0 }}>
      <Box c={active ? 'white' : 'gray.3'} h={20} w="max-content" mx="auto" pos="relative">
        {icon}
        {isLocked && <IconLock size={12} style={{ position: 'absolute', top: -3, right: -12 }} />}
      </Box>
      <Text size="11px" lh="13px" c={active ? 'white' : 'gray.4'}>{label}</Text>
    </UnstyledButton>
  );
  return isLocked ? <Tooltip label={LOCKED_TOOL_HINT}>{ribbonButton}</Tooltip> : ribbonButton;
}

function RibbonTools({ tools, activePanel, width }: { tools: HeaderTool[]; activePanel: ToolPanel; width: number }) {
  const buttonsRef = useRef<HTMLDivElement>(null);
  const [rightEdges, setRightEdges] = useState<number[] | null>(null);

  useLayoutEffect(() => {
    const buttons = Array.from(buttonsRef.current?.children ?? []) as HTMLElement[];
    setRightEdges(buttons.map((button) => button.offsetLeft + button.offsetWidth));
  }, []);

  const widthBesideMore = width - RIBBON_BUTTON_MIN_WIDTH - RIBBON_BUTTON_GAP;
  // useElementSize answers 0 until the browser has measured the row
  const allFit = rightEdges === null || width === 0 || (rightEdges.at(-1) ?? 0) <= width;
  const shownCount = allFit ? tools.length : rightEdges.filter((edge) => edge <= widthBesideMore).length;
  const folded = tools.slice(shownCount);

  return (
    <Group ref={buttonsRef} h={TOOL_ROW_HEIGHT} gap={RIBBON_BUTTON_GAP} wrap="nowrap" pos="relative">
      {tools.slice(0, shownCount).map((tool) => (
        <RibbonButton key={tool.id} label={tool.label} icon={tool.icon} active={activePanel === tool.id} isLocked={tool.isLocked} onClick={tool.run} />
      ))}
      {folded.length > 0 && (
        <Menu shadow="md" position="bottom-end">
          <Menu.Target>
            <RibbonButton label="More" icon={<IconDots size={18} />} active={folded.some((tool) => tool.id === activePanel)} />
          </Menu.Target>
          <Menu.Dropdown>
            {folded.map((tool) => (
              <Menu.Item key={tool.id} leftSection={tool.icon} rightSection={tool.isLocked && <IconLock size={12} />} aria-description={tool.isLocked ? LOCKED_TOOL_HINT : undefined} onClick={tool.run}>
                {tool.label}
              </Menu.Item>
            ))}
          </Menu.Dropdown>
        </Menu>
      )}
    </Group>
  );
}

function ToolRow({ group, isMap, activePanel }: { group: HeaderToolGroup; isMap: boolean; activePanel: ToolPanel }) {
  const row = useElementSize();
  return (
    <Box ref={row.ref} flex={1} miw={0} style={{ overflow: 'hidden' }} data-testid="ribbon-tools">
      {isMap ? (
        <ScrollArea type="auto" scrollbars="x" scrollbarSize={10}>
          <Group h={TOOL_ROW_HEIGHT} gap={RIBBON_BUTTON_GAP} wrap="nowrap">
            {group.tools.map((tool) => (
              <RibbonButton key={tool.id} label={tool.label} icon={tool.icon} active={activePanel === tool.id} isLocked={tool.isLocked} onClick={tool.run} />
            ))}
            <Group gap="sm" mx="sm" wrap="nowrap" style={{ flexShrink: 0 }}>
              <RendererTabs />
              <FlyToSearch />
              <SiteRankingButton />
            </Group>
          </Group>
        </ScrollArea>
      ) : (
        <RibbonTools key={group.tools.map((tool) => tool.id).join()} tools={group.tools} activePanel={activePanel} width={row.width} />
      )}
    </Box>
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
            {HAS_SERVER ? <PlaceInWork /> : <ViewerName />}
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
          <ToolRow group={open} isMap={open === map} activePanel={activePanel} />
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
  return (
    <Group px="xs" style={{ columnGap: HEADER_GAP, rowGap: 0 }}>
      {HAS_SERVER ? (
        <Group h={HEADER_ROW_HEIGHT} gap="xs" wrap="nowrap" style={{ flexShrink: 0 }}>
          <IconGlobe size={20} style={{ color: 'var(--mantine-color-violet-4)' }} />
          <ProjectSwitcher />
          <LiveSessionControl />
          <NotificationsBell />
        </Group>
      ) : (
        <ViewerName />
      )}
      <Group h={HEADER_ROW_HEIGHT} gap="xs" wrap="nowrap" ml="auto" style={{ flexShrink: 0 }}>
        <PreferencesMenu />
        {HAS_SERVER && <AuthControl />}
      </Group>
    </Group>
  );
}

export function Header() {
  const isMobile = useMediaQuery(MOBILE_QUERY, false, { getInitialValueInEffect: false });
  return isMobile ? <PhoneHeader /> : <RibbonHeader />;
}
