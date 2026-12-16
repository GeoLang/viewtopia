import { render, screen } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { IfcElements } from '../../src/ifcPage/ifcElements';
import { ModelPanel } from '../../src/ifcPage/ModelPanel';
import { SAMPLE_WALL_AREAS, type GuidedStart } from '../../src/ifcPage/sampleModels';
import { modelElements } from '../../src/ifcPage/elementGroups';

window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

function openWith(guidedStart: GuidedStart | null) {
  const wall = (expressId: number, area: number) => ({
    id: `wall-${expressId}`,
    expressId,
    parentExpressId: null,
    treeKind: 'element' as const,
    class: 'IfcWall',
    name: null,
    storey: null,
    baseHeight: null,
    shape: null,
    location: { longitude: 0, latitude: 0, height: 0, radius: 1 },
    properties: [
      { key: SAMPLE_WALL_AREAS.groupBy, value: 'Brick on Block', units: null },
      { key: SAMPLE_WALL_AREAS.sumKey, value: area, units: 'm²' },
    ],
  });
  const elements = new IfcElements([wall(1, 1000.5), wall(2, 20)]);
  render(
    <MantineProvider env="test">
      <ModelPanel
        elements={elements}
        listed={modelElements(elements.byId.values())}
        guidedStart={guidedStart}
        idsCheck={{ idsFileName: null, checking: false, report: null, failure: null }}
        onOpenIds={vi.fn()}
        onOpenSampleIds={null}
        older={{ kind: 'none', failure: null }}
        onOpenOlder={vi.fn()}
        onOpenOlderSample={null}
        onCloseOlder={vi.fn()}
        onAddProperty={vi.fn()}
        onClose={vi.fn()}
      />
    </MantineProvider>,
  );
}

it.each([
  [null, 'Tree'],
  ['ids', 'Check'],
  ['compare', 'Compare'],
  ['floor_plan', 'Tree'],
  ['wall_areas', 'Count'],
] as const)('a %s start opens the %s tab', (guidedStart, tab) => {
  openWith(guidedStart);

  expect(screen.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true');
});

it('the wall area start has the area of each wall type added up', () => {
  openWith('wall_areas');

  expect(screen.getByTestId('ifc-counts')).toHaveTextContent('Brick on Block21,020.5');
});
