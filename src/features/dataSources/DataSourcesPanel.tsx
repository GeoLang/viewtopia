import { useState } from 'react';
import { ScrollArea, Tabs } from '@mantine/core';
import { IconBroadcast, IconBuildingBank, IconDatabase, IconFolders, IconUpload, IconWorldSearch, IconWorldWww } from '@tabler/icons-react';
import { PanelCard, PanelHeader } from '../../components/PanelCard';
import { changeLayers } from '../../store/layerHistory';
import { useOgcLayerStore } from '../../store/ogcLayers';
import type { ToolPanel } from '../../store/app';
import { addImportedLayer } from './importIntoViewer';
import { ArcgisTab } from './ArcgisTab';
import { OgcServicesTab } from './OgcServicesTab';
import { SqlWorkspaceTab } from './SqlWorkspaceTab';
import { FileImportTab } from './FileImportTab';
import { OpenDataTab } from '../openData/OpenDataTab';
import type { ServiceToOpen } from '../openData/openData';
import { LiveFeedsTab } from '../liveFeeds/LiveFeedsTab';

export type DataSourceTab = 'services' | 'database' | 'files' | 'arcgis' | 'openData' | 'liveFeeds';

/** the panels this one replaced, so an old id still opens the tab it named */
const TAB_FOR_PANEL: Partial<Record<NonNullable<ToolPanel>, DataSourceTab>> = {
  ogc: 'services',
  sqlWorkspace: 'database',
  import: 'files',
};

export function dataSourceTab(panel: ToolPanel): DataSourceTab {
  return (panel && TAB_FOR_PANEL[panel]) ?? 'services';
}

export function DataSourcesPanel({ tab, onClose }: { tab: DataSourceTab; onClose: () => void }) {
  const [activeTab, setActiveTab] = useState<DataSourceTab>(tab);
  const [servicesToOpen, setServicesToOpen] = useState<ServiceToOpen[]>([]);
  const ogcLayers = useOgcLayerStore((s) => s.layers);
  const removeOgcLayer = useOgcLayerStore((s) => s.removeLayer);

  return (
    <PanelCard width={520} maxHeight="80vh" testId="data-sources-panel">
      <PanelHeader icon={<IconFolders size={16} />} title="Data Sources" onClose={onClose} />

      <Tabs
        value={activeTab}
        styles={{ tab: { paddingInline: 'var(--mantine-spacing-xs)' } }}
        onChange={(value) => value && setActiveTab(value as DataSourceTab)}
        style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}
      >
        <Tabs.List mb="xs" grow>
          <Tabs.Tab value="services" leftSection={<IconWorldWww size={14} />}>
            Services
          </Tabs.Tab>
          <Tabs.Tab value="database" leftSection={<IconDatabase size={14} />}>
            Database
          </Tabs.Tab>
          <Tabs.Tab value="files" leftSection={<IconUpload size={14} />}>
            Files
          </Tabs.Tab>
          <Tabs.Tab value="arcgis" leftSection={<IconWorldSearch size={14} />}>
            ArcGIS
          </Tabs.Tab>
          <Tabs.Tab value="openData" leftSection={<IconBuildingBank size={14} />}>
            Open data
          </Tabs.Tab>
          <Tabs.Tab value="liveFeeds" leftSection={<IconBroadcast size={14} />}>
            Live
          </Tabs.Tab>
        </Tabs.List>

        <ScrollArea scrollbars="y" style={{ flex: 1, minHeight: 0 }}>
          <Tabs.Panel value="services">
            <OgcServicesTab
              key={servicesToOpen.length}
              serviceToOpen={servicesToOpen.at(-1)}
              layers={ogcLayers.filter(({ type }) => type !== 'local-raster')}
              onRemove={(id) => changeLayers(() => removeOgcLayer(id))}
            />
          </Tabs.Panel>
          <Tabs.Panel value="database">
            <SqlWorkspaceTab />
          </Tabs.Panel>
          <Tabs.Panel value="files">
            <FileImportTab onImport={addImportedLayer} />
          </Tabs.Panel>
          <Tabs.Panel value="arcgis">
            <ArcgisTab />
          </Tabs.Panel>
          <Tabs.Panel value="openData">
            <OpenDataTab
              onOpenService={(service) => {
                setServicesToOpen([...servicesToOpen, service]);
                setActiveTab('services');
              }}
            />
          </Tabs.Panel>
          <Tabs.Panel value="liveFeeds">
            <LiveFeedsTab />
          </Tabs.Panel>
        </ScrollArea>
      </Tabs>
    </PanelCard>
  );
}
