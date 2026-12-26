import { expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { ElementTree } from '../../src/features/elements/ElementTree';
import type { ElementQueries, ElementTreeNode } from '../../src/features/elements/elementService';

window.matchMedia = vi.fn().mockReturnValue({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});
Element.prototype.scrollIntoView = vi.fn();

function node(id: string, kind: string, hasChildren: boolean): ElementTreeNode {
  return { id, key: id, label: id, kind, hasChildren, ifcClass: 'IfcAny' };
}

const CHILDREN: Record<string, ElementTreeNode[]> = {
  root: [node('building', 'subject', true)],
  building: [node('ground', 'model', true), node('roof', 'model', true)],
  roof: [node('skylight', 'element', false)],
};

it('keeps the storey of a picked element open when the top of the tree is read last', async () => {
  const childrenRead: { nodeKey: string; answer: () => void }[] = [];
  const service = {
    getElementTreeChildren: ({ nodeKey = 'root' } = {}) =>
      new Promise((resolve) => {
        childrenRead.push({ nodeKey, answer: () => resolve({ nodes: CHILDREN[nodeKey] }) });
      }),
    getElementTreeParents: async () => ({
      path: ['building', 'roof', 'skylight'].map((id) => ({ id, kind: 'element' })),
    }),
  } as unknown as ElementQueries;
  const onError = vi.fn();
  render(
    <MantineProvider env="test">
      <ElementTree
        service={service}
        selected={new Set()}
        hidden={new Set()}
        focusedId="skylight"
        revealId="skylight"
        onSelectNode={() => {}}
        onError={onError}
      />
    </MantineProvider>,
  );
  await act(async () => {});
  const [topOfTree] = childrenRead.splice(0, 1);

  while (childrenRead.length > 0) await act(async () => childrenRead.shift()?.answer());
  expect(screen.getByTestId('element-row-skylight')).toBeInTheDocument();
  await act(async () => topOfTree.answer());
  while (childrenRead.length > 0) await act(async () => childrenRead.shift()?.answer());

  expect(screen.getByTestId('element-row-skylight')).toBeInTheDocument();
  expect(onError).not.toHaveBeenCalled();
});
