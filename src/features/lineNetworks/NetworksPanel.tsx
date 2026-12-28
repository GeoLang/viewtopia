import { ScrollArea, Tabs } from '@mantine/core';
import { IconAffiliate } from '@tabler/icons-react';
import { PanelCard, PanelHeader } from '../../components/PanelCard';
import { FacilityTab } from './FacilityTab';
import { NetworkTab } from './NetworkTab';
import { PublicRoadsTab } from './PublicRoadsTab';
import { RoadTab } from './RoadTab';

export function NetworksPanel({ onClose }: { onClose: () => void }) {
  return (
    <PanelCard width={360} maxHeight="80vh" testId="networks-panel">
      <PanelHeader icon={<IconAffiliate size={16} />} title="Networks" onClose={onClose} />
      <ScrollArea flex={1} offsetScrollbars>
        <Tabs defaultValue="network">
          <Tabs.List mb="xs">
            <Tabs.Tab value="network">Network</Tabs.Tab>
            <Tabs.Tab value="road">Road position</Tabs.Tab>
            <Tabs.Tab value="facility">Nearest facility</Tabs.Tab>
            <Tabs.Tab value="public">Public roads</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="network">
            <NetworkTab />
          </Tabs.Panel>
          <Tabs.Panel value="road">
            <RoadTab />
          </Tabs.Panel>
          <Tabs.Panel value="facility">
            <FacilityTab />
          </Tabs.Panel>
          <Tabs.Panel value="public">
            <PublicRoadsTab />
          </Tabs.Panel>
        </Tabs>
      </ScrollArea>
    </PanelCard>
  );
}
