import { Fragment } from 'react';
import { Tabs, Group, Button, Menu, ActionIcon, Tooltip } from '@mantine/core';
import {
  IconGlobe,
  IconMap,
  IconRuler,
  IconTool,
  IconDownload,
  IconListDetails,
  IconListNumbers,
  IconStack2,
  IconSettings,
  IconClick,
  IconClockHour4,
  IconPlug,
  IconLock,
} from '@tabler/icons-react';
import { useAppStore, type ToolPanel, type ViewerTab } from '../store/app';
import { useActivePaneTab, useSplitViewStore } from '../store/splitView';
import { toggleInspectPanel } from '../store/featurePicker';
import { useViewOnlyLive } from '../live/liveStore';
import { useSpaceTimeStore } from '../features/spacetime/store';
import { getPlugins, usePluginRegistryVersion } from '../plugins/registry';
import { AVAILABLE_TOOL_GROUPS } from './availableTools';
import { LOCKED_TOOL_HINT, openToolAfterLogin, useToolLocks } from './lockedTools';
import type { ToolMenuItem } from './toolMenus';
import { siteShortlist } from '../features/siteRanking/siteRanking';
import { useAgentLayerStore } from '../store/agentLayers';
import { exportMapPng } from './mapExport';
import { FlyToSearch } from './FlyToSearch';

const TAB_DATA: {
  value: ViewerTab;
  label: string;
  ariaLabel: string;
  icon: React.ReactNode;
}[] = [
  { value: 'globe', label: '3D', ariaLabel: '3D Globe', icon: <IconGlobe size={14} /> },
  { value: 'map', label: '2D', ariaLabel: '2D Map', icon: <IconMap size={14} /> },
];

export function RendererTabs() {
  const activePaneTab = useActivePaneTab();
  const setActivePaneTab = useSplitViewStore((s) => s.setActivePaneTab);
  return (
    <Tabs
      value={activePaneTab}
      onChange={(v) => v && setActivePaneTab(v as ViewerTab)}
      variant="pills"
      radius="sm"
      style={{ flexShrink: 0 }}
    >
      <Tabs.List style={{ flexWrap: 'nowrap' }}>
        {TAB_DATA.map((tab) => (
          <Tabs.Tab
            key={tab.value}
            value={tab.value}
            leftSection={tab.icon}
            size="xs"
            aria-label={tab.ariaLabel}
          >
            {tab.label}
          </Tabs.Tab>
        ))}
      </Tabs.List>
    </Tabs>
  );
}

export function SiteRankingButton() {
  const togglePanel = useAppStore((s) => s.togglePanel);
  const viewOnly = useViewOnlyLive();
  const hasRankedSites = useAgentLayerStore((s) => siteShortlist(s.layers) !== null);
  if (!hasRankedSites) return null;
  return (
    <Button
      size="xs"
      variant="light"
      leftSection={<IconListNumbers size={14} />}
      onClick={() => togglePanel(viewOnly ? 'siteRanking' : 'real-estate')}
      style={{ flexShrink: 0 }}
    >
      Site ranking
    </Button>
  );
}

export function PhoneToolbar() {
  const togglePanel = useAppStore((s) => s.togglePanel);
  const toggleSpaceTime = useSpaceTimeStore((s) => s.togglePanel);
  const viewOnly = useViewOnlyLive();
  const isLocked = useToolLocks();
  usePluginRegistryVersion();
  const plugins = getPlugins();

  const renderMenuItems = (items: ToolMenuItem[]) =>
    items.map((item) => (
      <Menu.Item
        key={item.panel}
        leftSection={<item.icon size={14} />}
        rightSection={isLocked(item) && <IconLock size={12} />}
        aria-description={isLocked(item) ? LOCKED_TOOL_HINT : undefined}
        onClick={() => (isLocked(item) ? openToolAfterLogin(item.panel) : togglePanel(item.panel))}
      >
        {item.label}
      </Menu.Item>
    ));

  const measureIcon = (
    <Tooltip label="Measure (M)"><ActionIcon aria-label="Measure" size="sm" variant="subtle" color="gray" onClick={() => togglePanel('measure')}><IconRuler size={14} /></ActionIcon></Tooltip>
  );
  const layersIcon = (
    <Tooltip label="Layers"><ActionIcon aria-label="Layers" size="sm" variant="subtle" color="gray" onClick={() => togglePanel('layers')}><IconStack2 size={14} /></ActionIcon></Tooltip>
  );
  const legendIcon = (
    <Tooltip label="Legend"><ActionIcon aria-label="Legend" size="sm" variant="subtle" color="gray" onClick={() => togglePanel('legend')}><IconListDetails size={14} /></ActionIcon></Tooltip>
  );
  const inspectIcon = (
    <Tooltip label="Inspect"><ActionIcon aria-label="Inspect" size="sm" variant="subtle" color="gray" onClick={toggleInspectPanel}><IconClick size={14} /></ActionIcon></Tooltip>
  );
  return (
    <Group gap={6} style={{ flex: 1, minWidth: 0, overflowX: 'auto' }} wrap="nowrap">
      <RendererTabs />
      <SiteRankingButton />
      <FlyToSearch />
      {viewOnly ? (
        <>
          {measureIcon}
          {layersIcon}
          {legendIcon}
          {inspectIcon}
        </>
      ) : (
        <>
          {layersIcon}
          {inspectIcon}
          <Menu shadow="md" width={210}>
            <Menu.Target>
              <Tooltip label="All tools">
                <ActionIcon aria-label="All tools" size="sm" variant="subtle" color="gray">
                  <IconTool size={14} />
                </ActionIcon>
              </Tooltip>
            </Menu.Target>
            <Menu.Dropdown mah="70vh" style={{ overflowY: 'auto' }}>
              <Menu.Item leftSection={<IconRuler size={14} />} onClick={() => togglePanel('measure')}>
                Measure
              </Menu.Item>
              <Menu.Item leftSection={<IconListDetails size={14} />} onClick={() => togglePanel('legend')}>
                Legend
              </Menu.Item>
              {AVAILABLE_TOOL_GROUPS.map(({ group, sections: [first, ...rest] }) => (
                <Fragment key={group}>
                  <Menu.Label>{group}</Menu.Label>
                  {renderMenuItems(first)}
                  {group === 'Actions' && (
                    <Menu.Item leftSection={<IconDownload size={14} />} onClick={exportMapPng}>
                      Export PNG
                    </Menu.Item>
                  )}
                  {group === 'Analysis' && (
                    <Menu.Item leftSection={<IconClockHour4 size={14} />} onClick={toggleSpaceTime}>
                      Space-Time
                    </Menu.Item>
                  )}
                  {renderMenuItems(rest.flat())}
                </Fragment>
              ))}
              {plugins.length > 0 && <Menu.Label>Plugins</Menu.Label>}
              {plugins.map((p) => (
                <Menu.Item
                  key={p.id}
                  leftSection={p.icon ?? <IconPlug size={14} />}
                  onClick={() => togglePanel(p.id as ToolPanel)}
                >
                  {p.name}
                </Menu.Item>
              ))}
              <Menu.Divider />
              <Menu.Item leftSection={<IconSettings size={14} />} onClick={() => togglePanel('settings')}>
                Settings
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </>
      )}
    </Group>
  );
}
