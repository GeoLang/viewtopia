import { useCallback, useState } from 'react';
import type { BCFTopic } from '@ifc-lite/bcf';
import { Box, Stack, Tabs, Text } from '@mantine/core';
import { IconHierarchy2 } from '@tabler/icons-react';
import { PanelCard, PanelHeader } from '../components/PanelCard';
import { navigationHint } from '../features/bim/BimModeBadge';
import { BimViewControls } from '../features/bim/BimModeControls';
import { useBimModeStore } from '../features/bim/store';
import { meshedContentsOf, type ElementTreeNode } from '../features/elements/elementService';
import { ElementTree } from '../features/elements/ElementTree';
import { flyToElements } from '../features/elements/flyToElements';
import { useElementStore } from '../features/elements/store';
import type { AddProperty } from './AddPropertyForm';
import { CheckTab } from './CheckTab';
import { CompareTab, type OlderModelState } from './CompareTab';
import { CountTab } from './CountTab';
import { CLASS_KEY } from './elementGroups';
import { FindTab } from './FindTab';
import { isRoom, type IfcElement, type IfcElements } from './ifcElements';
import { IssuesTab } from './IssuesTab';
import { SAMPLE_WALL_AREAS, type GuidedStart } from './sampleModels';
import type { IdsCheckState } from './useIdsCheck';

function TreeTab({ elements }: { elements: IfcElements }) {
  const session = useBimModeStore((state) => state.session);
  const navigation = useBimModeStore((state) => state.navigation);
  const floorHeight = useBimModeStore((state) => state.floorHeight);
  const notice = useBimModeStore((state) => state.notice);
  const selected = useElementStore((state) => state.selected);
  const hidden = useElementStore((state) => state.hidden);
  const focused = useElementStore((state) => state.focused);
  const [failure, setFailure] = useState<string | null>(null);
  const showFailure = useCallback(
    (reason: unknown) => setFailure(reason instanceof Error ? reason.message : String(reason)),
    [],
  );

  const selectNode = async (node: ElementTreeNode, additive: boolean) => {
    const meshed = await meshedContentsOf(elements, node);
    const contents = node.kind === 'element' ? meshed : meshed.filter((row) => !isRoom(row));
    if (contents.length === 0) {
      useElementStore.getState().focusElement(node.id);
      return;
    }
    useElementStore
      .getState()
      .selectElement(node.id, { additive, fromScene: false, contents: contents.map((row) => row.id) });
    flyToElements(contents);
  };

  return (
    <Stack gap="xs">
      {session && <BimViewControls session={session} />}
      <Text size="xs" c={notice ? 'yellow' : 'dimmed'}>
        {notice ?? navigationHint(navigation, floorHeight)}
      </Text>
      <ElementTree
        service={elements}
        selected={selected}
        hidden={hidden}
        focusedId={focused?.id ?? null}
        revealId={focused?.fromScene ? focused.id : null}
        onSelectNode={(node, additive) => {
          selectNode(node, additive).catch(showFailure);
        }}
        onError={showFailure}
      />
      {failure && (
        <Text size="xs" c="red">
          {failure}
        </Text>
      )}
    </Stack>
  );
}

const FIRST_TAB: Record<GuidedStart, string> = {
  ids: 'check',
  compare: 'compare',
  floor_plan: 'tree',
  wall_areas: 'count',
};

export function ModelPanel({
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
  onClose,
}: {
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
  onClose: () => void;
}) {
  const [tab, setTab] = useState<string | null>(guidedStart ? FIRST_TAB[guidedStart] : 'tree');

  const openTab = (next: string | null) => {
    useElementStore.getState().setColorById(null);
    useElementStore.getState().clearSelection();
    setTab(next);
  };

  return (
    <PanelCard width={380} anchor="left" maxHeight="calc(100vh - 80px)" testId="ifc-model">
      <PanelHeader icon={<IconHierarchy2 size={16} />} title="Model" onClose={onClose} />
      <Tabs value={tab} onChange={openTab} keepMounted={false} styles={{ tab: { paddingInline: 8 } }}>
        <Tabs.List grow mb="xs">
          <Tabs.Tab value="tree">Tree</Tabs.Tab>
          <Tabs.Tab value="find">Find</Tabs.Tab>
          <Tabs.Tab value="count">Count</Tabs.Tab>
          <Tabs.Tab value="check">Check</Tabs.Tab>
          <Tabs.Tab value="issues">Issues</Tabs.Tab>
          <Tabs.Tab value="compare">Compare</Tabs.Tab>
        </Tabs.List>
        <Box mah="calc(100vh - 200px)" style={{ overflowY: 'auto' }}>
          <Tabs.Panel value="tree">
            <TreeTab elements={elements} />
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
    </PanelCard>
  );
}
