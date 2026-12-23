import { useEffect } from 'react';
import { ActionIcon, Group, Tabs, Tooltip } from '@mantine/core';
import { useElementSize } from '@mantine/hooks';
import { IconChevronUp, IconListDetails, IconStack2 } from '@tabler/icons-react';
import { LegendPanel } from '../features/symbology/LegendPanel';
import { useSpaceTimeStore } from '../features/spacetime/store';
import { useAppStore, type MapCardTab } from '../store/app';
import { LayerManager, useLayerRows } from './layers/LayerManager';
import { PANEL_CARD_STYLE } from './PanelCard';

// widths with margins, from .map-card and .panel-dock in global.css and SpaceTimePanel
const MAP_CARD_SPACE = 316;
const TOOL_PANEL_SPACE = 408;
const SPACE_TIME_SPACE = 396;

export function MapCard() {
  const { tab, folded } = useAppStore((s) => s.mapCard);
  const crowdedOut = useAppStore((s) => s.mapCardCrowdedOut);
  const setCrowdedOut = useAppStore((s) => s.setMapCardCrowdedOut);
  const foldMapCard = useAppStore((s) => s.foldMapCard);
  const activePanel = useAppStore((s) => s.activePanel);
  const setActivePanel = useAppStore((s) => s.setActivePanel);
  const spaceTimeOpen = useSpaceTimeStore((s) => s.panelOpen);
  const { count } = useLayerRows();
  const { ref, width: mapWidth } = useElementSize();

  const neededWidth =
    MAP_CARD_SPACE +
    (activePanel ? TOOL_PANEL_SPACE : 0) +
    (spaceTimeOpen ? SPACE_TIME_SPACE : 0);
  // useElementSize returns zero until the first layout
  const tooNarrow = mapWidth > 0 && mapWidth < neededWidth;
  useEffect(() => setCrowdedOut(tooNarrow), [tooNarrow, setCrowdedOut]);

  // a panel opened on a phone or in chat mode is still open when the window widens or the mode ends
  useEffect(() => {
    if (activePanel === 'layers' || activePanel === 'legend') setActivePanel(activePanel);
  }, [activePanel, setActivePanel]);

  return (
    <div ref={ref}>
      {folded || crowdedOut ? (
        <Tooltip label="Show layers and legend" position="right">
          <ActionIcon
            className="map-card-button"
            data-map-card="folded"
            aria-label="Show layers and legend"
            variant="default"
            size="lg"
            onClick={() => setActivePanel(tab)}
          >
            <IconStack2 size={18} />
          </ActionIcon>
        </Tooltip>
      ) : (
        <Tabs
          className="map-card"
          data-map-card="open"
          value={tab}
          onChange={(chosen) => setActivePanel(chosen as MapCardTab)}
          keepMounted={false}
          color="violet"
          style={PANEL_CARD_STYLE}
        >
          <Group gap={4} wrap="nowrap" mb="xs">
            <Tabs.List flex={1}>
              <Tabs.Tab value="layers" px={8} py={6} fz="xs" leftSection={<IconStack2 size={14} />}>
                {`Layers (${count})`}
              </Tabs.Tab>
              <Tabs.Tab value="legend" px={8} py={6} fz="xs" leftSection={<IconListDetails size={14} />}>
                Legend
              </Tabs.Tab>
            </Tabs.List>
            <ActionIcon
              aria-label="Fold layers and legend"
              title="Fold layers and legend"
              size="sm"
              variant="subtle"
              color="gray"
              onClick={foldMapCard}
            >
              <IconChevronUp size={14} />
            </ActionIcon>
          </Group>
          <Tabs.Panel value="layers" className="map-card-contents">
            <LayerManager />
          </Tabs.Panel>
          <Tabs.Panel value="legend" className="map-card-contents">
            <LegendPanel />
          </Tabs.Panel>
        </Tabs>
      )}
    </div>
  );
}
