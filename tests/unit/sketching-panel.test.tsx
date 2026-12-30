import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';

vi.mock('../../src/toolbox/topoi', () => ({
  loadTopoi: vi.fn(async () => undefined),
  topoiReshape: vi.fn(),
  topoiOrthogonalize: vi.fn(),
  topoiExtendLine: vi.fn(),
  topoiTrimLine: vi.fn(),
}));

import sketching from '../../src/plugins/sketching';
import type { PluginContext } from '../../src/plugins/sdk';
import { useDrawStore, type DrawnFeature } from '../../src/store/draw';
import {
  topoiExtendLine,
  topoiOrthogonalize,
  topoiReshape,
  topoiTrimLine,
} from '../../src/toolbox/topoi';
import { frameFor, unprojectFc } from '../../src/toolbox/projection';
import { initSync } from '../../src/toolbox/wasm/topoi_wasm';

window.matchMedia = vi.fn().mockReturnValue({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
});
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
Element.prototype.scrollIntoView = vi.fn();

const SQUARE: DrawnFeature = {
  id: 'square',
  type: 'Polygon',
  coords: [[7, 45], [7.01, 45], [7.01, 45.01], [7, 45.01]],
  color: '#fff',
  lineWidth: 2,
};
const LINE: DrawnFeature = {
  id: 'line',
  type: 'LineString',
  coords: [[7.002, 44.99], [7.002, 45.005]],
  color: '#fff',
  lineWidth: 2,
};
const SQUARE_LABEL = '#1 Polygon (4 pts)';
const LINE_LABEL = '#2 LineString (2 pts)';

function collection(geometry: GeoJSON.Geometry): GeoJSON.FeatureCollection {
  return { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry }] };
}

const closedSquare: GeoJSON.Position[] = [...SQUARE.coords, SQUARE.coords[0]];

const set = vi.fn();

function renderPanel() {
  const ctx: PluginContext = {
    map: {
      flyTo: vi.fn(),
      getCursorCoords: () => null,
      onMapClick: () => () => {},
      addGeoJsonLayer: vi.fn(),
      removeLayer: vi.fn(),
      fitBounds: vi.fn(),
    },
    store: {
      getLayers: () => [],
      getActivePanel: () => 'sketching',
      getBasemap: () => 'dark',
      setCustomBasemap: vi.fn(),
      getRenderer: () => 'maplibre',
      getSettings: () => ({}),
    },
    api: { fetch: vi.fn(), baseUrl: '' },
    settings: { get: vi.fn(), set, getAll: () => ({}) },
    close: vi.fn(),
  };
  const { Panel } = sketching;
  render(
    <MantineProvider>
      <Panel ctx={ctx} />
    </MantineProvider>,
  );
}

function pick(select: string, option: string) {
  fireEvent.click(screen.getByRole('combobox', { name: select }));
  fireEvent.click(within(screen.getByRole('listbox', { name: select })).getByText(option));
}

async function apply() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Apply Tool' }));
  });
}

const drawnCoords = (id: string) =>
  useDrawStore.getState().features.find((feature) => feature.id === id)?.coords;

beforeEach(() => {
  vi.clearAllMocks();
  useDrawStore.setState({
    ...useDrawStore.getInitialState(),
    features: [SQUARE, LINE],
  });
});

describe('the sketching panel', () => {
  it('shows every tool as implemented', () => {
    renderPanel();
    for (const tool of [
      '✏️ Reshape Boundary',
      '↔️ Extend / Trim',
      '⊾ Orthogonalize (90°)',
      '🧲 Configure Snapping',
    ]) {
      pick('Tool', tool);
      expect(screen.queryByText(/not implemented/i)).toBeNull();
    }
  });

  it('replaces the reshaped polygon with the result and takes it back on undo', async () => {
    vi.mocked(topoiReshape).mockReturnValue(
      collection({
        type: 'Polygon',
        coordinates: [[[7, 45], [7.02, 45], [7.02, 45.01], [7, 45.01], [7, 45]]],
      }),
    );
    renderPanel();
    pick('Tool', '✏️ Reshape Boundary');
    pick('Feature to reshape', SQUARE_LABEL);
    pick('Reshape with line', LINE_LABEL);
    await apply();

    expect(topoiReshape).toHaveBeenCalledWith(
      collection({ type: 'Polygon', coordinates: [closedSquare] }),
      collection({ type: 'LineString', coordinates: LINE.coords }),
      0.01,
    );
    expect(drawnCoords('square')).toEqual([[7, 45], [7.02, 45], [7.02, 45.01], [7, 45.01]]);
    expect(screen.getByText(/Reshaped: 4 → 4 vertices, area \+/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Undo last edit' }));
    expect(drawnCoords('square')).toEqual(SQUARE.coords);
    expect(screen.queryByRole('button', { name: 'Undo last edit' })).toBeNull();
  });

  it('orthogonalizes with the angle threshold in the field', async () => {
    vi.mocked(topoiOrthogonalize).mockReturnValue(
      collection({ type: 'Polygon', coordinates: [closedSquare] }),
    );
    renderPanel();
    pick('Tool', '⊾ Orthogonalize (90°)');
    pick('Feature', SQUARE_LABEL);
    fireEvent.change(screen.getByLabelText('Angle threshold (°)'), { target: { value: '30' } });
    await apply();

    expect(topoiOrthogonalize).toHaveBeenCalledWith(
      collection({ type: 'Polygon', coordinates: [closedSquare] }),
      30,
    );
  });

  it('extends or trims the picked end', async () => {
    const edited = collection({ type: 'LineString', coordinates: [[7.002, 44.99], [7.002, 45]] });
    vi.mocked(topoiExtendLine).mockReturnValue(edited);
    vi.mocked(topoiTrimLine).mockReturnValue(edited);
    const line = collection({ type: 'LineString', coordinates: LINE.coords });
    const target = collection({ type: 'Polygon', coordinates: [closedSquare] });
    renderPanel();
    pick('Tool', '↔️ Extend / Trim');
    pick('Line to edit', LINE_LABEL);
    pick('Target', SQUARE_LABEL);

    fireEvent.click(screen.getByLabelText('Trim'));
    await apply();
    expect(topoiTrimLine).toHaveBeenCalledWith(line, 'end', target, 0.01);
    expect(topoiExtendLine).not.toHaveBeenCalled();
    expect(drawnCoords('line')).toEqual([[7.002, 44.99], [7.002, 45]]);

    fireEvent.click(screen.getByRole('button', { name: 'Undo last edit' }));
    fireEvent.click(screen.getByLabelText('Extend'));
    fireEvent.click(screen.getByLabelText('Start'));
    await apply();
    expect(topoiExtendLine).toHaveBeenCalledWith(line, 'start', target, 0.01);
  });

  it('shows the topoi error and leaves the feature alone', async () => {
    vi.mocked(topoiReshape).mockImplementation(() => {
      throw new Error('the sketch crosses the boundary once');
    });
    renderPanel();
    pick('Tool', '✏️ Reshape Boundary');
    pick('Feature to reshape', SQUARE_LABEL);
    pick('Reshape with line', LINE_LABEL);
    await apply();

    expect(screen.getByText('the sketch crosses the boundary once')).toBeInTheDocument();
    expect(drawnCoords('square')).toEqual(SQUARE.coords);
  });

  it('shows why a squared polygon is not valid', async () => {
    initSync({ module: readFileSync(join(process.cwd(), 'src/toolbox/wasm/topoi_wasm_bg.wasm')) });
    const actual = await vi.importActual<typeof import('../../src/toolbox/topoi')>(
      '../../src/toolbox/topoi',
    );
    vi.mocked(topoiOrthogonalize).mockImplementation(actual.topoiOrthogonalize);
    const notchedRing = [
      [0, 0], [5, -0.5], [10, 0], [10, 10], [5.5, 10], [5.5, -0.3], [4.5, -0.3], [4.5, 10], [0, 10],
    ];
    const notched = unprojectFc(
      collection({ type: 'LineString', coordinates: notchedRing }),
      frameFor([7, 45, 7, 45]),
    ).features[0].geometry as GeoJSON.LineString;
    const coords = notched.coordinates as [number, number][];
    useDrawStore.setState({ features: [{ ...SQUARE, coords }] });

    renderPanel();
    pick('Tool', '⊾ Orthogonalize (90°)');
    pick('Feature', '#1 Polygon (9 pts)');
    await apply();

    expect(screen.getByText(/the squared polygon is not valid: exterior ring crosses itself/)).toBeInTheDocument();
    expect(drawnCoords('square')).toEqual(coords);
  });

  it('saves each snap setting change', () => {
    renderPanel();
    pick('Tool', '🧲 Configure Snapping');
    fireEvent.click(screen.getByLabelText('Snap while drawing'));
    fireEvent.change(screen.getByLabelText('Tolerance (px)'), { target: { value: '15' } });
    fireEvent.click(screen.getByLabelText('Edges'));

    const saved = {
      enabled: true,
      tolerancePx: 15,
      kinds: { endpoint: true, vertex: true, intersection: true, edge: false },
    };
    expect(set).toHaveBeenLastCalledWith('snapping', saved);
    expect(useDrawStore.getState().snapping).toEqual(saved);
  });

  it('says to zoom in when the view has too many vertices', () => {
    renderPanel();
    pick('Tool', '🧲 Configure Snapping');
    expect(screen.queryByText('Zoom in to snap')).toBeNull();
    act(() => useDrawStore.setState({ tooManySnapCandidates: true }));
    expect(screen.getByText('Zoom in to snap')).toBeInTheDocument();
  });
});
