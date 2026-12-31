import { useEffect, useRef } from 'react';
import { Box, Button, Divider, Stack, Tabs, Text } from '@mantine/core';
import { CountTab } from '../../ifcPage/CountTab';
import { ElementFacts } from '../../ifcPage/ElementDetails';
import { CLASS_KEY } from '../../ifcPage/elementGroups';
import { FindTab } from '../../ifcPage/FindTab';
import { IfcTree } from '../../ifcPage/IfcTree';
import type { OpenIfcModel } from '../../ifcPage/openIfcModels';
import { useModelTab } from '../../ifcPage/useModelTab';
import { useTiles3dLayerStore } from '../../store/tiles3dLayers';
import { useElementStore } from '../elements/store';
import { LocalIfcPlace } from './LocalIfcPlace';

const COUNT_BY_CLASS = { groupBy: CLASS_KEY, sumKey: null };

export function LocalIfcElements({ open }: { open: OpenIfcModel }) {
  const { layerId, listed, notice, model } = open;
  const { tab, openTab } = useModelTab('tree');
  const placement = useTiles3dLayerStore(({ layers }) => layers.find(({ id }) => id === layerId)?.placement);
  const focused = useElementStore((state) => state.focused);
  const hasHiddenElements = useElementStore((state) => state.hidden.size > 0 || state.isolated !== null);
  const element = focused && model.elements.byId.get(focused.id);
  const detailsRef = useRef<HTMLDivElement | null>(null);
  const note = notice ?? model.missingGeometry;

  useEffect(
    () => () => {
      // Find and Count colour the model, and another model can be the open one by now
      const elements = useElementStore.getState();
      if (elements.model?.layerId === layerId) elements.setColorById(null);
    },
    [layerId],
  );

  useEffect(() => {
    if (focused?.fromScene) detailsRef.current?.scrollIntoView({ block: 'start' });
  }, [focused]);

  return (
    <Stack gap="xs">
      {placement && <LocalIfcPlace open={open} placement={placement} />}
      {note && (
        <Text size="xs" c="dimmed">
          {note}
        </Text>
      )}
      {hasHiddenElements && (
        <Button
          size="compact-xs"
          variant="light"
          onClick={() => {
            useElementStore.getState().showHidden();
            useElementStore.getState().endIsolation();
          }}
        >
          Show everything
        </Button>
      )}
      <Tabs value={tab} onChange={openTab} keepMounted={false}>
        <Tabs.List grow mb="xs">
          <Tabs.Tab value="tree">Tree</Tabs.Tab>
          <Tabs.Tab value="find">Find</Tabs.Tab>
          <Tabs.Tab value="count">Count</Tabs.Tab>
        </Tabs.List>
        <Box mah="40vh" style={{ overflowY: 'auto' }}>
          <Tabs.Panel value="tree">
            <IfcTree elements={model.elements} />
          </Tabs.Panel>
          <Tabs.Panel value="find">
            <FindTab elements={listed} />
          </Tabs.Panel>
          <Tabs.Panel value="count">
            <CountTab elements={listed} firstGrouping={COUNT_BY_CLASS} />
          </Tabs.Panel>
        </Box>
      </Tabs>
      {element && (
        <Stack ref={detailsRef} gap="xs" data-testid="local-ifc-element">
          <Divider label={element.label || element.ifcClass} labelPosition="left" />
          <ElementFacts element={element} onChangeProperty={null} />
        </Stack>
      )}
    </Stack>
  );
}
