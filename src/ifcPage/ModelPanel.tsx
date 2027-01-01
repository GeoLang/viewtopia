import { Stack, Text } from '@mantine/core';
import { IconHierarchy2 } from '@tabler/icons-react';
import { PanelCard, PanelHeader } from '../components/PanelCard';
import { navigationHint } from '../features/bim/BimModeBadge';
import { BimViewControls } from '../features/bim/BimModeControls';
import { useBimModeStore } from '../features/bim/store';
import type { IfcElements } from './ifcElements';
import { IfcTree } from './IfcTree';
import { ModelTabs, type ModelTabsProps } from './ModelTabs';

function TreeTab({ elements }: { elements: IfcElements }) {
  const session = useBimModeStore((state) => state.session);
  const navigation = useBimModeStore((state) => state.navigation);
  const floorHeight = useBimModeStore((state) => state.floorHeight);
  const notice = useBimModeStore((state) => state.notice);

  return (
    <Stack gap="xs">
      {session && <BimViewControls session={session} />}
      <Text size="xs" c={notice ? 'yellow' : 'dimmed'}>
        {notice ?? navigationHint(navigation, floorHeight)}
      </Text>
      <IfcTree elements={elements} />
    </Stack>
  );
}

export function ModelPanel({ onClose, ...model }: ModelTabsProps & { onClose: () => void }) {
  return (
    <PanelCard width={380} anchor="left" maxHeight="calc(100vh - 80px)" testId="ifc-model">
      <PanelHeader icon={<IconHierarchy2 size={16} />} title="Model" onClose={onClose} />
      <ModelTabs
        {...model}
        tree={<TreeTab elements={model.elements} />}
        tabStyle={{ paddingInline: 8 }}
        maxHeight="calc(100vh - 200px)"
      />
    </PanelCard>
  );
}
