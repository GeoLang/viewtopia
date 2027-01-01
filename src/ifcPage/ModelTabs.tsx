import type { CSSProperties, ReactNode } from 'react';
import type { BCFTopic } from '@ifc-lite/bcf';
import { Box, Tabs } from '@mantine/core';
import type { AddProperty } from './AddPropertyForm';
import { CheckTab } from './CheckTab';
import { CompareTab, type OlderModelState } from './CompareTab';
import { CountTab } from './CountTab';
import { CLASS_KEY } from './elementGroups';
import { FindTab } from './FindTab';
import type { IfcElement, IfcElements } from './ifcElements';
import { IssuesTab } from './IssuesTab';
import { SAMPLE_WALL_AREAS, type GuidedStart } from './sampleModels';
import type { IdsCheckState } from './useIdsCheck';
import { useModelTab } from './useModelTab';

const FIRST_TAB: Record<GuidedStart, string> = {
  ids: 'check',
  compare: 'compare',
  floor_plan: 'tree',
  wall_areas: 'count',
};

export interface ModelTabsProps {
  elements: IfcElements;
  listed: IfcElement[];
  guidedStart: GuidedStart | null;
  idsCheck: IdsCheckState;
  onOpenIds: (file: File) => void;
  onOpenSampleIds: (() => void) | null;
  modelName: string;
  center: number[];
  issues: BCFTopic[];
  onChangeIssues: (issues: BCFTopic[]) => void;
  older: OlderModelState;
  onOpenOlder: (file: File) => void;
  onOpenOlderSample: (() => void) | null;
  onCloseOlder: () => void;
  onAddProperty: AddProperty;
}

export function ModelTabs({
  elements,
  listed,
  guidedStart,
  idsCheck,
  onOpenIds,
  onOpenSampleIds,
  modelName,
  center,
  issues,
  onChangeIssues,
  older,
  onOpenOlder,
  onOpenOlderSample,
  onCloseOlder,
  onAddProperty,
  tree,
  tabStyle,
  maxHeight,
}: ModelTabsProps & { tree: ReactNode; tabStyle: CSSProperties; maxHeight: string }) {
  const { tab, openTab } = useModelTab(guidedStart ? FIRST_TAB[guidedStart] : 'tree');

  return (
    <Tabs value={tab} onChange={openTab} keepMounted={false} styles={{ tab: tabStyle }}>
      <Tabs.List grow mb="xs">
        <Tabs.Tab value="tree">Tree</Tabs.Tab>
        <Tabs.Tab value="find">Find</Tabs.Tab>
        <Tabs.Tab value="count">Count</Tabs.Tab>
        <Tabs.Tab value="check">Check</Tabs.Tab>
        <Tabs.Tab value="issues">Issues</Tabs.Tab>
        <Tabs.Tab value="compare">Compare</Tabs.Tab>
      </Tabs.List>
      <Box mah={maxHeight} style={{ overflowY: 'auto' }}>
        <Tabs.Panel value="tree">
          {tree}
        </Tabs.Panel>
        <Tabs.Panel value="find">
          <FindTab elements={listed} />
        </Tabs.Panel>
        <Tabs.Panel value="count">
          <CountTab
            elements={listed}
            firstGrouping={guidedStart === 'wall_areas' ? SAMPLE_WALL_AREAS : { groupBy: CLASS_KEY, sumKey: null }}
          />
        </Tabs.Panel>
        <Tabs.Panel value="check">
          <CheckTab
            elements={listed}
            idsCheck={idsCheck}
            onOpenIds={onOpenIds}
            onOpenSampleIds={onOpenSampleIds}
            onAddProperty={onAddProperty}
            onReportFailures={() => openTab('issues')}
          />
        </Tabs.Panel>
        <Tabs.Panel value="issues">
          <IssuesTab
            scene={{ elements, center }}
            listed={listed}
            modelName={modelName}
            issues={issues}
            idsReport={idsCheck.report}
            onChangeIssues={onChangeIssues}
          />
        </Tabs.Panel>
        <Tabs.Panel value="compare">
          <CompareTab
            listed={listed}
            state={older}
            onOpenOlder={onOpenOlder}
            onOpenOlderSample={onOpenOlderSample}
            onClose={onCloseOlder}
          />
        </Tabs.Panel>
      </Box>
    </Tabs>
  );
}
