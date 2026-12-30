import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MantineProvider } from '@mantine/core';
import { MergeScenario } from '../../src/features/scenario/MergeScenario';
import { addGeoJsonLayer } from '../../src/lib/mapLayers';
import { geojsonToWkbHex } from '../../src/lib/wkb';
import { useAgentLayerStore } from '../../src/store/agentLayers';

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

const point = (x: number): GeoJSON.Point => ({ type: 'Point', coordinates: [x, 0] });
const wkb = (x: number) => [...Buffer.from(geojsonToWkbHex(point(x)), 'hex')];

const conflict = (id: string, type: string, ours: object | null, theirs: object | null) => ({
  feature_id: id,
  conflict_type: type,
  ours_geometry: ours && point(1),
  theirs_geometry: theirs && point(2),
  base_geometry: point(0),
  ours_properties: ours,
  theirs_properties: theirs,
  base_properties: {},
});

const CONFLICTS = [
  conflict('lamp', 'property_conflict', { name: 'lamp', watt: 40 }, { name: 'lamp', watt: 60 }),
  conflict('tree', 'delete_modify', null, { name: 'tree', height: 9 }),
];

let heads: Record<string, string>;
let posted: { path: string; body: unknown }[];

function serve(conflicts: unknown[], answer: unknown) {
  heads = { main: 'main-1', plan: 'plan-1' };
  posted = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const path = url.replace('/api/v1', '');
      const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as Response;
      if (init?.method === 'POST') {
        posted.push({ path, body: JSON.parse(String(init.body)) });
        return json(answer);
      }
      const branch = /^\/branches\/(\w+)$/.exec(path);
      if (branch) return json({ head: heads[branch[1]] });
      if (path === '/diff/main-1/plan-1') {
        return json({
          operations: [
            { Insert: { feature_id: 'bench', geometry_wkb: wkb(5) } },
            { Update: { feature_id: 'lamp', geometry_wkb: wkb(2) } },
            { Delete: { feature_id: 'gate' } },
          ],
        });
      }
      if (path === '/branches/main/merge/plan/preview') return json({ conflicts });
      if (path.startsWith('/branches/main/features?')) {
        return json({ features: [{ id: 'gate', geometry_wkb: wkb(8), properties: {} }] });
      }
      throw new Error(`nothing answers ${path}`);
    }),
  );
}

function renderMerge() {
  render(
    <MantineProvider env="test">
      <MergeScenario base={{ id: 'main', name: 'main' }} scenario={{ id: 'plan', name: 'plan' }} />
    </MantineProvider>,
  );
  fireEvent.click(screen.getByTestId('scenario-merge-preview'));
}

function branchPoint(): number[] {
  const [layer] = useAgentLayerStore.getState().layers;
  return (layer.geojson.features[0].geometry as GeoJSON.Point).coordinates;
}

async function choose(name: string, option: string) {
  fireEvent.click(await screen.findByRole('combobox', { name: `Choice for ${name}` }));
  fireEvent.click(await screen.findByRole('option', { name: option }));
}

beforeEach(() => {
  useAgentLayerStore.setState({ layers: [], rasterLayers: [], markers: [], generation: 0 });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('merging a scenario', () => {
  it('draws the changes and both sides of a conflict', async () => {
    serve(CONFLICTS, {});
    renderMerge();
    await screen.findByText('1 added');
    expect(screen.getByText('1 deleted')).toBeInTheDocument();
    const [layer] = useAgentLayerStore.getState().layers;
    const drawn = layer.geojson.features.map(({ properties, geometry }) => [
      properties?.feature,
      properties?.change,
      (geometry as GeoJSON.Point).coordinates[0],
    ]);
    expect(drawn).toEqual([
      ['gate', 'deleted', 8],
      ['bench', 'added', 5],
      ['lamp', 'base', 1],
      ['lamp', 'scenario', 2],
      ['tree', 'scenario', 2],
    ]);
  });

  it('merges only when every conflict has a side, and sends each choice', async () => {
    serve(CONFLICTS, { success: true });
    renderMerge();
    await screen.findByText('watt: 40 in main, 60 in the scenario');
    expect(screen.getByTestId('scenario-merge')).toBeDisabled();
    await choose('lamp', 'Combine, main where both changed a value');
    await choose('tree', 'Keep main (deleted)');
    fireEvent.click(screen.getByTestId('scenario-merge'));
    await screen.findByText('plan is merged into main.');
    expect(posted).toEqual([
      {
        path: '/branches/main/merge/plan/resolve',
        body: {
          author: 'viewtopia',
          resolutions: [
            { feature_id: 'lamp', strategy: 'auto_merge' },
            { feature_id: 'tree', strategy: 'ours' },
          ],
        },
      },
    ]);
    expect(useAgentLayerStore.getState().layers).toEqual([]);
  });

  it('merges without a choice when nothing conflicts and redraws the base branch', async () => {
    serve([], { status: 'success' });
    addGeoJsonLayer('ptolemy-branch-main', { type: 'FeatureCollection', features: [
      { type: 'Feature', properties: {}, geometry: point(1) },
    ] });
    renderMerge();
    await waitFor(() => expect(screen.getByTestId('scenario-merge')).toBeEnabled());
    fireEvent.click(screen.getByTestId('scenario-merge'));
    await screen.findByText('plan is merged into main.');
    expect(posted.map(({ path }) => path)).toEqual(['/branches/main/merge/plan']);
    await waitFor(() => expect(branchPoint()).toEqual([8, 0]));
  });

  it('refuses to merge a preview the branches have moved away from', async () => {
    serve([], { status: 'success' });
    renderMerge();
    await waitFor(() => expect(screen.getByTestId('scenario-merge')).toBeEnabled());
    heads.main = 'main-2';
    fireEvent.click(screen.getByTestId('scenario-merge'));
    await screen.findByText(/Preview the merge again/);
    expect(posted).toEqual([]);
  });

  it('shows the reason ptolemy gives with a 200', async () => {
    serve(CONFLICTS, { success: false, error: 'no resolution for conflicting feature x' });
    renderMerge();
    fireEvent.click(await screen.findByRole('button', { name: 'All scenario' }));
    fireEvent.click(screen.getByTestId('scenario-merge'));
    await screen.findByText('no resolution for conflicting feature x');
  });
});
