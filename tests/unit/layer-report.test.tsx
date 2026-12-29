import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { LayerManager } from '../../src/components/layers/LayerManager';
import { ToolPanels } from '../../src/components/ToolPanels';
import { useAuthStore } from '../../src/features/auth/store';
import { OpenOnlyReportForVisitors } from '../../src/features/rasterTools/LayerReportPanel';
import { useLiveStore } from '../../src/live/liveStore';
import { useAgentLayerStore, type AgentLayer } from '../../src/store/agentLayers';
import { useAppStore } from '../../src/store/app';
import { useOgcLayerStore } from '../../src/store/ogcLayers';
import { draw, stubMantineBrowserGlobals } from './stubs/liveTestHelpers';

const REPORT = {
  kind: 'report',
  values: [{ name: 'Area', value: 2_085_078.9, unit: 'm²' }],
  notes: ['The basin reaches the edge of the heights and is not complete.'],
};
const FEATURES = {
  type: 'FeatureCollection',
  features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [7, 46] }, properties: {} }],
} satisfies GeoJSON.FeatureCollection;

const assetPath = (id: string) => `/tiles/v1/assets/${id}`;

function resultLayer(id: string): AgentLayer {
  return { id, name: id, geojson: FEATURES, resultUrl: `${assetPath(id)}/documents/doc.geojson?tile_key=key` };
}

let files: Record<string, unknown>;
let saved: { name: string; blob: Blob }[];

function visitMap() {
  useLiveStore.setState({ documentId: 'doc-1', role: 'view', guest: true });
  draw(
    <>
      <LayerManager />
      <ToolPanels />
      <OpenOnlyReportForVisitors />
    </>,
  );
}

beforeEach(() => {
  stubMantineBrowserGlobals();
  files = {};
  saved = [];
  vi.stubGlobal('fetch', async (url: string) =>
    url in files ? Response.json(files[url]) : new Response(null, { status: 404 }),
  );
  let newest: Blob;
  URL.createObjectURL = (blob) => {
    newest = blob as Blob;
    return 'blob:file';
  };
  URL.revokeObjectURL = () => {};
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    saved.push({ name: this.download, blob: newest });
  });
  useAuthStore.setState({ token: null });
  useAppStore.setState({ layers: [], activePanel: null });
  useOgcLayerStore.setState({ layers: [] });
  useAgentLayerStore.setState({ layers: [] });
});

afterEach(() => {
  cleanup();
  useLiveStore.setState({ documentId: null, role: 'edit', guest: false });
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('opens the only report of a shared map, with its notes and both files, and once', async () => {
  files = {
    [`${assetPath('basin')}/documents/summary.json?tile_key=key`]: REPORT,
    [`${assetPath('basin')}/documents/doc.geojson?tile_key=key`]: FEATURES,
  };
  useAgentLayerStore.setState({ layers: [resultLayer('basin')] });
  visitMap();

  const panel = await screen.findByTestId('layer-report-panel');
  expect(panel).toHaveTextContent('208.51 ha');
  expect(panel).toHaveTextContent('is not complete');
  fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
  fireEvent.click(screen.getByRole('button', { name: 'Download GeoJSON' }));
  await waitFor(() => expect(saved.map(({ name }) => name)).toEqual(['basin.csv', 'basin.geojson']));
  expect(JSON.parse(await saved[1].blob.text())).toEqual(FEATURES);

  act(() => useAppStore.getState().setActivePanel(null));
  expect(screen.queryByTestId('layer-report-panel')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Report of basin' }));
  expect(screen.getByTestId('layer-report-panel')).toHaveTextContent('208.51 ha');
});

it('leaves the choice to the visitor when the map has two reports, one of them of a raster', async () => {
  files = {
    [`${assetPath('north')}/documents/summary.json?tile_key=key`]: REPORT,
    [`${assetPath('south')}/imagery/tilejson.json?tile_key=key`]: { bounds: [7, 46, 8, 47], summary: REPORT },
  };
  useAgentLayerStore.setState({ layers: [resultLayer('north')] });
  useOgcLayerStore.setState({
    layers: [
      { id: 'south', name: 'south', type: 'xyz', url: `${assetPath('south')}/imagery/{z}/{x}/{y}.png?tile_key=key` },
    ],
  });
  visitMap();

  fireEvent.click(await screen.findByRole('button', { name: 'Report of south' }));
  expect(screen.getByRole('button', { name: 'Report of north' })).toBeInTheDocument();
  const panel = screen.getByTestId('layer-report-panel');
  expect(panel).toHaveTextContent('south');
  expect(screen.queryByRole('button', { name: 'Download GeoJSON' })).not.toBeInTheDocument();
});

it('has no report button on a layer whose result is a count, and asks nothing of other servers', async () => {
  const asked = vi.fn(async () => Response.json({ kind: 'features', count: 1 }));
  vi.stubGlobal('fetch', asked);
  const elsewhere = { ...resultLayer('elsewhere'), resultUrl: 'https://example.com/documents/doc.geojson' };
  useAgentLayerStore.setState({ layers: [resultLayer('contours'), elsewhere] });
  visitMap();

  await waitFor(() => expect(asked).toHaveBeenCalledTimes(1));
  expect(asked).toHaveBeenCalledWith(`${assetPath('contours')}/documents/summary.json?tile_key=key`);
  expect(screen.queryByRole('button', { name: /^Report of/ })).not.toBeInTheDocument();
  expect(useAppStore.getState().activePanel).toBeNull();
});
