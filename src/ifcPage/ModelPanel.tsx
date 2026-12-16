import { useCallback, useState } from 'react';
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
import { CheckTab } from './CheckTab';
import { CompareTab, type OlderModelState } from './CompareTab';
import { CountTab } from './CountTab';
import { FindTab } from './FindTab';
import type { IfcElement, IfcElements } from './ifcElements';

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
    const contents = await meshedContentsOf(elements, node);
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

export function ModelPanel({
  elements,
  listed,
  older,
  onOpenOlder,
  onOpenOlderSample,
  onCloseOlder,
  onAddProperty,
  onClose,
}: {
  elements: IfcElements;
  listed: IfcElement[];
  older: OlderModelState;
  onOpenOlder: (file: File) => void;
  onOpenOlderSample: (() => void) | null;
  onCloseOlder: () => void;
  onAddProperty: (elements: IfcElement[], key: string, value: string | number | boolean) => Promise<void>;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<string | null>('tree');

  const openTab = (next: string | null) => {
    useElementStore.getState().setColorById(null);
    useElementStore.getState().clearSelection();
    setTab(next);
  };

  return (
    <PanelCard width={340} anchor="left" maxHeight="calc(100vh - 80px)" testId="ifc-model">
      <PanelHeader icon={<IconHierarchy2 size={16} />} title="Model" onClose={onClose} />
      <Tabs value={tab} onChange={openTab} keepMounted={false} styles={{ tab: { paddingInline: 8 } }}>
        <Tabs.List grow mb="xs">
          <Tabs.Tab value="tree">Tree</Tabs.Tab>
          <Tabs.Tab value="find">Find</Tabs.Tab>
          <Tabs.Tab value="count">Count</Tabs.Tab>
          <Tabs.Tab value="check">Check</Tabs.Tab>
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
            <CountTab elements={listed} />
          </Tabs.Panel>
          <Tabs.Panel value="check">
            <CheckTab elements={listed} onAddProperty={onAddProperty} />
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
