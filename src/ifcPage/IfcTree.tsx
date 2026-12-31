import { useCallback, useState } from 'react';
import { Text } from '@mantine/core';
import { meshedContentsOf, type ElementTreeNode } from '../features/elements/elementService';
import { ElementTree } from '../features/elements/ElementTree';
import { useElementStore } from '../features/elements/store';
import { flyToIfcElements } from './flyToIfcElements';
import { isRoom, type IfcElements } from './ifcElements';

export function IfcTree({ elements }: { elements: IfcElements }) {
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
    flyToIfcElements(contents);
  };

  return (
    <>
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
    </>
  );
}
